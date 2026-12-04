import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeSupabase } from "./fakeSupabase";

// 取消了的单不占资源（lib/assignment.ts 的 occupiesCard）—— 那几天资源能配给别人。
// 反过来，把取消的单改回来，它重新占资源，就可能跟已经配上的撞。这是「分配第 3 条」的又一条路，
// 三个改状态的入口都得在服务端拦（lib/occupancy.ts 的 editClashCheck）：
// 排期总览浮动条（save-field）、批量改状态（bulk-status）、Order 管理的编辑表单。

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  },
}));
vi.mock("@/lib/supabase", () => ({
  get supabase() {
    return (globalThis as any).__fakeSupabase;
  },
}));

let fake: ReturnType<typeof createFakeSupabase>;
beforeEach(() => {
  vi.resetModules();
  fake = createFakeSupabase({
    orders: [
      // 取消了的单：12/20~12/21 配过 sara
      { id: "o-cancelled", demand_days: ["2026-12-20", "2026-12-21"], status: "cancelled", location: "locaa", amount: 80, male_count: 1, female_count: 0, customer_id: "r1" },
      // 取消之后，sara 12/21 配给了这一单
      { id: "o-new", demand_days: ["2026-12-21"], status: "created", location: "locaa", amount: 40, male_count: 1, female_count: 0, customer_id: "r2" },
      // 另一单取消的，日子跟谁都不撞
      { id: "o-free", demand_days: ["2026-12-25"], status: "cancelled", location: "locaa", amount: 40, male_count: 1, female_count: 0, customer_id: "r3" },
    ],
    resources: [{ id: "s-sara", holder_name: "sara lee", validity: "{(,)}" }],
    order_assignments: [
      { id: "a1", order_id: "o-cancelled", resource_id: "s-sara" },
      { id: "a2", order_id: "o-new", resource_id: "s-sara" },
      { id: "a3", order_id: "o-free", resource_id: "s-sara" },
    ],
  });
  (globalThis as any).__fakeSupabase = fake.client;
});

const ord = (id: string) => fake.db.orders.find((o: any) => o.id === id)!;

async function saveField(body: Record<string, unknown>) {
  const { POST } = await import("@/app/admin/overview/save-field/route");
  const res = await POST(new Request("http://test/x", { method: "POST", body: JSON.stringify(body) }) as any);
  return { status: res.status, json: await res.json() };
}

async function bulk(ids: string[], status: string) {
  const { POST } = await import("@/app/admin/overview/bulk-status/route");
  const res = await POST(
    new Request("http://test/x", { method: "POST", body: JSON.stringify({ order_ids: ids, status }) }) as any
  );
  return { status: res.status, json: await res.json() };
}

describe("排期总览浮动条：把取消的单改回来", () => {
  it("撞上同一个资源已经配给别人的那天：拦住，说清是谁哪天，同一请求里别的字段也不写", async () => {
    const r = await saveField({ order_id: "o-cancelled", status: "created", location: "akaad" });
    expect(r.status).toBe(400);
    expect(r.json.error).toContain("sara lee");
    expect(r.json.error).toContain("2026-12-21");
    expect(ord("o-cancelled")).toMatchObject({ status: "cancelled", location: "locaa" });
  });

  it("不撞的照常改回来", async () => {
    expect((await saveField({ order_id: "o-free", status: "created" })).status).toBe(200);
    expect(ord("o-free").status).toBe("created");
  });

  it("取消一单（往取消那边改）不用查", async () => {
    expect((await saveField({ order_id: "o-new", status: "cancelled" })).status).toBe(200);
    expect(ord("o-new").status).toBe("cancelled");
  });
});

describe("批量改状态", () => {
  it("一批里有一单会撞：整批不改", async () => {
    const r = await bulk(["o-cancelled", "o-free"], "complete");
    expect(r.status).toBe(400);
    expect(r.json.error).toContain("2026-12-21");
    expect(ord("o-cancelled").status).toBe("cancelled");
    expect(ord("o-free").status).toBe("cancelled");
  });

  it("两单都是取消的、改回来互相撞：也拦", async () => {
    ord("o-new").status = "cancelled";
    // 「待处理」批量本来就设不了（bulkSetRejection），用一个能批量设的，免得被那条拦下来看着像过了
    const r = await bulk(["o-cancelled", "o-new"], "complete");
    expect(r.status).toBe(400);
    expect(r.json.error).toContain("2026-12-21");
    expect(ord("o-cancelled").status).toBe("cancelled");
    expect(ord("o-new").status).toBe("cancelled");
  });
});

describe("Order 管理编辑表单（updateOrder 调的那一层）", () => {
  // updateOrder 是页面里没导出的 Server Action，这里直接测它写库前调的 editClashCheck
  it("改日子撞上同一个资源在别单的日子：拦住（原来这条路改日子不查撞）", async () => {
    const { editClashCheck } = await import("@/lib/occupancy");
    expect(await editClashCheck([{ id: "o-free", days: ["2026-12-21"], status: "created" }])).toContain("2026-12-21");
  });

  it("日子没变的不拦 —— 别的单原来就有的冲突，不是这次改出来的", async () => {
    const { editClashCheck } = await import("@/lib/occupancy");
    expect(await editClashCheck([{ id: "o-new", days: ["2026-12-21"], status: "complete" }])).toBeNull();
  });
});
