import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createFakeSupabase, loadSchemaColumns } from "./fakeSupabase";
import { keepQrcode, parseQrFilters, parseQrStatus, qrFiltersQuery, qrSender } from "@/lib/chatQrcodes";


vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/headers", () => ({ cookies: () => ({ get: () => undefined }) }));
vi.mock("@/lib/supabase", () => ({
  get supabase() {
    return (globalThis as any).__fakeSupabase;
  },
}));

const G1 = "11111111-1111-4111-8111-111111111111";
const Q1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const Q2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let fake: ReturnType<typeof createFakeSupabase>;

beforeEach(() => {
  vi.resetModules();
  fake = createFakeSupabase({
    chat_qrcodes: [
      { id: Q1, dedup_key: "k1", group_name: "Xyz 活动", group_id: G1, sender: "Alex", screenshot: "a.png", crop: "a_qr1.png", status: "new", admin_note: null },
      { id: Q2, dedup_key: "k2", group_name: "Xyz 活动", group_id: G1, sender: null, screenshot: "b.png", crop: "b_qr1.png", status: "new", admin_note: null },
    ],
  });
  (globalThis as any).__fakeSupabase = fake.client;
});

function form(fields: Record<string, string | string[]>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) f.append(k, x);
  return f;
}

async function act(name: "updateQrcode" | "bulkUpdateQrcodes", fields: Record<string, string | string[]>) {
  const mod = await import("@/app/admin/chat-qrcodes/actions");
  return mod[name](form(fields)).catch((e: Error) => e.message);
}

const row = (id: string) => fake.db.chat_qrcodes.find((r: any) => r.id === id);

describe("updateQrcode", () => {
  it("改状态，回到原来的筛选", async () => {
    expect(await act("updateQrcode", { id: Q1, status: "handled", back: `?group=${G1}` })).toBe(
      `REDIRECT:/admin/chat-qrcodes?group=${G1}`
    );
    expect(row(Q1).status).toBe("handled");
  });

  it("表单里没有备注字段就不动备注；有就去空白存，空的存 null", async () => {
    await act("updateQrcode", { id: Q1, status: "new", admin_note: " 加群码 " });
    expect(row(Q1).admin_note).toBe("加群码");
    await act("updateQrcode", { id: Q1, status: "ignored" });
    expect(row(Q1).admin_note).toBe("加群码");
    await act("updateQrcode", { id: Q1, status: "ignored", admin_note: "  " });
    expect(row(Q1).admin_note).toBeNull();
  });

  it("认不出的状态不写库（需求的 contacted 在这里也不认）", async () => {
    expect(await act("updateQrcode", { id: Q1, status: "contacted", back: "?status=all" })).toBe(
      "REDIRECT:/admin/chat-qrcodes?status=all&error=bad"
    );
    expect(row(Q1).status).toBe("new");
  });

  it("表单里夹带的其他列不会写进去", async () => {
    await act("updateQrcode", { id: Q1, status: "handled", sender: "别人", crop: "x.png" });
    expect(row(Q1).sender).toBe("Alex");
    expect(row(Q1).crop).toBe("a_qr1.png");
  });

  it("back 只认本页的筛选", async () => {
    expect(await act("updateQrcode", { id: Q1, status: "handled", back: "https://evil.example" })).toBe("REDIRECT:/admin/chat-qrcodes");
    expect(await act("updateQrcode", { id: Q1, status: "handled", back: "?next=https://evil.example&group=x" })).toBe(
      "REDIRECT:/admin/chat-qrcodes"
    );
  });
});

describe("bulkUpdateQrcodes", () => {
  it("勾上的一起改，不是 uuid 的丢掉", async () => {
    expect(await act("bulkUpdateQrcodes", { ids: [Q1, Q2, "not-a-uuid"], bulk_status: "ignored" })).toBe(
      "REDIRECT:/admin/chat-qrcodes?bulk=2"
    );
    expect([row(Q1).status, row(Q2).status]).toEqual(["ignored", "ignored"]);
  });

  it("没勾、状态不对都不写库", async () => {
    expect(await act("bulkUpdateQrcodes", { bulk_status: "ignored" })).toBe("REDIRECT:/admin/chat-qrcodes?error=none_selected");
    expect(await act("bulkUpdateQrcodes", { ids: [Q1], bulk_status: "won" })).toBe("REDIRECT:/admin/chat-qrcodes?error=bad");
    expect(row(Q1).status).toBe("new");
  });
});

describe("筛选", () => {
  it("默认只看新的；认不出的参数当没筛", () => {
    expect(parseQrFilters({})).toEqual({ status: "new", group: "" });
    expect(parseQrFilters({ status: "won", group: "x" })).toEqual({ status: "new", group: "" });
    expect(parseQrFilters({ status: "all", group: "none" })).toEqual({ status: "all", group: "none" });
    expect(parseQrStatus("handled")).toBe("handled");
  });

  it("URL 里默认值不写", () => {
    expect(qrFiltersQuery(parseQrFilters({}))).toBe("");
    expect(qrFiltersQuery(parseQrFilters({ group: G1 }), { status: "all" })).toBe(`?status=all&group=${G1}`);
  });

  it("按群筛；none = 没挂到群上的（群删了 group_id 置空）", () => {
    expect(keepQrcode({ group_id: G1 }, parseQrFilters({ group: G1 }))).toBe(true);
    expect(keepQrcode({ group_id: null }, parseQrFilters({ group: G1 }))).toBe(false);
    expect(keepQrcode({ group_id: null }, parseQrFilters({ group: "none" }))).toBe(true);
    expect(keepQrcode({ group_id: G1 }, parseQrFilters({ group: "none" }))).toBe(false);
  });

  it("发言人没截到（null / 空白）给 null，页面上显示「没认出」", () => {
    expect(qrSender(null)).toBeNull();
    expect(qrSender("  ")).toBeNull();
    expect(qrSender(" Alex ")).toBe("Alex");
  });
});

describe("表结构（0037）", () => {
  const INGEST_FIELDS = ["dedup_key", "group_name", "group_id", "sender", "sent_at", "sent_time", "captured_at", "screenshot", "crop", "qr_version"];

  it("0001_init.sql 和 0037 都有 Collector 送来的每一列，dedup_key 唯一（upsert on_conflict 靠它）", () => {
    for (const path of ["supabase/migrations/0001_init.sql", "supabase/migrations/0037_chat_qrcodes.sql"]) {
      const cols = loadSchemaColumns(path)!.get("chat_qrcodes")!;
      for (const f of INGEST_FIELDS) expect(cols.has(f), `${path} 缺 ${f}`).toBe(true);
      expect(readFileSync(path, "utf8")).toMatch(/dedup_key text not null unique/);
    }
  });

  it("两边的列一模一样（从零建库和增量迁移结果一致）", () => {
    const a = [...loadSchemaColumns("supabase/migrations/0001_init.sql")!.get("chat_qrcodes")!].sort();
    const b = [...loadSchemaColumns("supabase/migrations/0037_chat_qrcodes.sql")!.get("chat_qrcodes")!].sort();
    expect(a).toEqual(b);
  });

  it("没有存二维码内容的列（只记「发了一张」，不解码）", () => {
    const cols = [...loadSchemaColumns("supabase/migrations/0001_init.sql")!.get("chat_qrcodes")!];
    expect(cols.filter((c) => /payload|content|url|decoded|text/.test(c))).toEqual([]);
  });
});
