import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { accountHidden, buildOrderHolderText, findHolderEntry, stripAccount, type OrderHolderCard } from "@/lib/holderDoc";
import { createHolderDocSource } from "@/lib/holderDocSource";
import { googleDocsToken } from "@/lib/googleAccessToken";

// 排期总览分配态：把持有人信息文档里的内容拿回来复制。两种问法：
//   ?resource=<资源 id>&order=<单 id>  一个人那一段（点资源名 / 手机上的复制按钮）
//   ?order=<单 id>                 这单配的所有人，「男1: …  女1: …」拼好（复制全部，lib/holderDoc.ts 的 buildOrderHolderText）
// 都带单号：Beta 的单不给账号密码，要看这单的地点（accountHidden）
// /admin 下由 middleware 拦着，没登录管理员进不来。
//
// **这段信息（生日、地址、账号密码）不落地**：不写库、不打日志，浏览器那边 no-store。
// 服务器内存里记着一份文档内容，文档改过才重读（lib/holderDocSource.ts 有规矩和为什么）。
// 报错信息里也不带文档内容。按资源 id 查持有人姓名，不信浏览器传来的名字。

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };

// 模块级：同一个服务器进程里所有请求共用这一份内存
const holderEntries = createHolderDocSource(googleDocsToken, (url, init) =>
  fetch(url, { ...init, cache: "no-store" }),
);

export async function GET(req: NextRequest) {
  const resourceId = req.nextUrl.searchParams.get("resource");
  const orderId = req.nextUrl.searchParams.get("order");
  const id = resourceId ?? orderId ?? "";
  if (!UUID.test(id) || !orderId || !UUID.test(orderId)) return NextResponse.json({ error: "参数不对" }, { status: 400, headers: NO_STORE });

  const cardsQuery: Promise<{ cards: OrderHolderCard[] | null; error: string | null }> = resourceId
    ? Promise.resolve(
        supabase.from("resources").select("holder_name, holder_gender, item_type").eq("id", resourceId).maybeSingle(),
      ).then((r) =>
        r.error ? { cards: null, error: r.error.message } : { cards: r.data ? [r.data] : [], error: null },
      )
    : Promise.resolve(
        supabase.from("order_assignments").select("resources(holder_name, holder_gender, item_type)").eq("order_id", orderId),
      ).then((r) =>
        r.error
          ? { cards: null, error: r.error.message }
          : { cards: (r.data ?? []).map((a: any) => a.resources).filter(Boolean), error: null },
      );
  const orderQuery = Promise.resolve(supabase.from("orders").select("location").eq("id", orderId).maybeSingle());
  const [q, o, doc] = await Promise.all([
    cardsQuery,
    orderQuery,
    holderEntries().then(
      (entries) => ({ entries, error: null }),
      (e) => ({ entries: null, error: e instanceof Error ? e.message : "读持有人文档失败" }),
    ),
  ]);
  if (!q.cards) return NextResponse.json({ error: q.error }, { status: 500, headers: NO_STORE });
  if (o.error) return NextResponse.json({ error: o.error.message }, { status: 500, headers: NO_STORE });
  if (!o.data) return NextResponse.json({ error: "没有这一单" }, { status: 404, headers: NO_STORE });
  const location: string | null = o.data.location ?? null;
  if (resourceId && q.cards.length === 0) return NextResponse.json({ error: "没有这个资源" }, { status: 404, headers: NO_STORE });
  if (!doc.entries) return NextResponse.json({ error: doc.error }, { status: 502, headers: NO_STORE });

  if (!resourceId) {
    const r = buildOrderHolderText(q.cards, doc.entries, location);
    if (!r.ok) return NextResponse.json({ error: r.reason }, { headers: NO_STORE });
    return NextResponse.json({ name: `${r.count} 个人`, text: r.text }, { headers: NO_STORE });
  }

  const beta = accountHidden(location, q.cards[0].item_type);
  const m = findHolderEntry(doc.entries, q.cards[0].holder_name, beta);
  if (!m.ok) return NextResponse.json({ error: m.reason }, { headers: NO_STORE });
  return NextResponse.json(
    { name: m.entry.name, text: beta ? stripAccount(m.entry.text) : m.entry.text },
    { headers: NO_STORE },
  );
}
