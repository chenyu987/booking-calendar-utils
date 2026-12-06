import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { holderDoc } from "@/lib/holderDocServer";
import { choosePayment, PAY_COLUMN, paymentGroup } from "@/lib/paymentInfo";

// 排期总览「复制付款信息」：POST { order } → 这单的客人该用的那段付款信息（locaj 加元那组，别的美元那组）。
//
// **一个客人固定一个账户**（2026-12-06 用户定的）：客人身上记着（customers.pay_usd / pay_cad，迁移 0037）
// 就还是它；没记过、或者文档里那家删了 / 改名了，挑现在用的人最少的那家，写回客人身上。
// 会写库所以是 POST。账号本身不进库，每次从持有人信息那份 Google Doc 读（lib/holderDocServer.ts 共用缓存）。
// /admin 下由 middleware 拦着。

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { order?: unknown } | null;
  const orderId = typeof body?.order === "string" ? body.order : "";
  if (!UUID.test(orderId)) return fail("参数不对", 400);

  // 查单和问文档同时走，两边都是往外的来回
  const [o, doc] = await Promise.all([
    Promise.resolve(supabase.from("orders").select("location, customer_id").eq("id", orderId).maybeSingle()),
    holderDoc().then(
      (d) => ({ payments: d.payments, error: null }),
      (e) => ({ payments: null, error: e instanceof Error ? e.message : "读文档失败" }),
    ),
  ]);
  if (o.error) return fail(o.error.message, 500);
  if (!o.data) return fail("没有这一单", 404);
  if (!o.data.customer_id) return fail("这单还没有客人", 400);
  if (!doc.payments) return fail(doc.error ?? "读文档失败", 502);

  const group = paymentGroup(o.data.location);
  const col = PAY_COLUMN[group];
  const blocks = doc.payments[group];
  if (!blocks.length) {
    return fail(group === "cad" ? "文档里没找到加元（Interac）那组付款信息" : "文档里没找到付款信息", 502);
  }
  const reply = (key: string, text: string) => NextResponse.json({ group, key, text }, { headers: NO_STORE });

  const r = await supabase.from("customers").select(col).eq("id", o.data.customer_id).maybeSingle();
  if (r.error) return fail(r.error.message, 500);
  if (!r.data) return fail("找不到这单的客人", 404);
  const current = ((r.data as Record<string, string | null>)[col] ?? null) as string | null;

  // 记过、文档里也还有：不用数，直接给
  const kept = choosePayment(blocks, current, {});
  if (kept && !kept.isNew) return reply(kept.block.key, kept.block.text);

  // 数每家现在几个客人在用（只数文档里还有的那几家）
  const used = await supabase.from("customers").select(col).in(col, blocks.map((b) => b.key));
  if (used.error) return fail(used.error.message, 500);
  const inUse: Record<string, number> = {};
  for (const row of (used.data ?? []) as Record<string, string>[]) inUse[row[col]] = (inUse[row[col]] ?? 0) + 1;
  const picked = choosePayment(blocks, current, inUse)!;

  // 只在客人身上还是刚才读到的那个值时写：两台设备同时点同一个客人，后到的那次写不进去，
  // 改用先到的那次写的 —— 不然两边各复制出一个账户，客人手上就是两套了
  const upd = supabase.from("customers").update({ [col]: picked.block.key }).eq("id", o.data.customer_id);
  const w = await (current === null ? upd.is(col, null) : upd.eq(col, current)).select("id");
  if (w.error) return fail(w.error.message, 500);
  if (w.data?.length) return reply(picked.block.key, picked.block.text);

  const again = await supabase.from("customers").select(col).eq("id", o.data.customer_id).maybeSingle();
  const now = ((again.data as Record<string, string | null> | null)?.[col] ?? null) as string | null;
  const hit = blocks.find((b) => b.key === now);
  if (again.error || !hit) return fail("刚好有人同时在改这位客人的付款账户，再点一下", 409);
  return reply(hit.key, hit.text);
}
