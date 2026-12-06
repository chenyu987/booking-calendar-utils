import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { createFakeSupabase } from "./fakeSupabase";

// /admin/payment-info（app/admin/payment-info/route.ts）：一个客人固定一个收款账户，记在客人身上（0037）。
// 盯的是：记过的不换、新客人分人最少的那家并写回、locaj 走加元那列、文档里没了的重新分。

vi.mock("@/lib/supabase", () => ({
  get supabase() {
    return (globalThis as any).__fakeSupabase;
  },
}));

const DOC = {
  entries: [],
  payments: {
    usd: [
      { key: "Chase", text: "请老板 chase" },
      { key: "Citi", text: "请老板 citi" },
    ],
    cad: [
      { key: "TD Bank", text: "请老板 td" },
      { key: "RBC", text: "请老板 rbc" },
    ],
  },
};
vi.mock("@/lib/holderDocServer", () => ({ holderDoc: async () => DOC }));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [R1, R2, R3] = [id(1), id(2), id(3)];
const [O1, O2, O3, OW] = [id(11), id(12), id(13), id(14)];

let fake: ReturnType<typeof createFakeSupabase>;
beforeEach(() => {
  fake = createFakeSupabase({
    customers: [
      { id: R1, pay_usd: "Citi", pay_cad: null },
      { id: R2, pay_usd: null, pay_cad: null },
      { id: R3, pay_usd: "Wells Fargo", pay_cad: null }, // 文档里已经没有这家了
    ],
    orders: [
      { id: O1, customer_id: R1, location: "locaa" },
      { id: O2, customer_id: R2, location: "locaa" },
      { id: O3, customer_id: R3, location: "locaf" },
      { id: OW, customer_id: R2, location: "locaj" },
    ],
  });
  (globalThis as any).__fakeSupabase = fake.client;
});

const post = async (order: unknown) => {
  const { POST } = await import("@/app/admin/payment-info/route");
  return POST(new NextRequest("http://x/admin/payment-info", { method: "POST", body: JSON.stringify({ order }) }));
};
const customer = (rid: string) => fake.db.customers.find((r: any) => r.id === rid);

describe("/admin/payment-info", () => {
  it("客人记过的：还是那家，不写库", async () => {
    const j = await (await post(O1)).json();
    expect(j).toMatchObject({ group: "usd", key: "Citi", text: "请老板 citi" });
    expect(fake.writes.filter((w: any) => w.op === "update")).toHaveLength(0);
  });

  it("新客人：分现在用的人最少的那家，写回客人身上；再点还是它", async () => {
    // Citi 已经有 R1 在用，Chase 没人 → Chase
    expect((await (await post(O2)).json()).key).toBe("Chase");
    expect(customer(R2).pay_usd).toBe("Chase");
    expect((await (await post(O2)).json()).key).toBe("Chase");
  });

  it("locaj 的单走加元那列，跟美元那列各记各的", async () => {
    const j = await (await post(OW)).json();
    expect(j).toMatchObject({ group: "cad", key: "TD Bank" });
    expect(customer(R2).pay_cad).toBe("TD Bank");
    expect(customer(R2).pay_usd).toBeNull();
  });

  it("记的那家文档里没了：重新分一家并改掉", async () => {
    const j = await (await post(O3)).json();
    expect(j.key).toBe("Chase");
    expect(customer(R3).pay_usd).toBe("Chase");
  });

  it("参数不对 400，没有这单 404", async () => {
    expect((await post("x")).status).toBe(400);
    expect((await post(id(99))).status).toBe(404);
  });
});
