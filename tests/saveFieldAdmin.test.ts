import { describe, it, expect, beforeEach, vi } from "vitest";
import { createFakeSupabase } from "./fakeSupabase";

// 排期总览分配浮动条上改「这一单是谁的」（/admin/overview/save-field 的 admin_id）。
// 认不出来的管理员整个拒掉，而且同一个请求里的别的字段也一个都不写 —— 拦在写库之前。

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/supabase", () => ({
  get supabase() {
    return (globalThis as any).__fakeSupabase;
  },
}));

let fake: ReturnType<typeof createFakeSupabase>;
beforeEach(() => {
  vi.resetModules();
  fake = createFakeSupabase({
    admins: [
      { id: "a-admin1", name: "Admin1" },
      { id: "a-admin2", name: "admin2" },
    ],
    orders: [{ id: "o1", admin_id: "a-admin1", location: "locaa" }],
  });
  (globalThis as any).__fakeSupabase = fake.client;
});

async function post(body: Record<string, unknown>) {
  const { POST } = await import("@/app/admin/overview/save-field/route");
  const res = await POST(
    new Request("http://test/admin/overview/save-field", {
      method: "POST",
      body: JSON.stringify({ order_id: "o1", ...body }),
    }) as any
  );
  return res.status;
}

describe("分配浮动条上改是谁的单", () => {
  it("Admin1 的单改成 admin2 的", async () => {
    expect(await post({ admin_id: "a-admin2" })).toBe(200);
    expect(fake.db.orders[0].admin_id).toBe("a-admin2");
  });

  it("**没有这个管理员：拒掉，同一请求里的地点也不写**", async () => {
    expect(await post({ admin_id: "a-ghost", location: "akaad" })).toBe(400);
    expect(fake.db.orders[0]).toMatchObject({ admin_id: "a-admin1", location: "locaa" });
  });

  it("空串 / 不是字符串：拒掉，不当成「清空」", async () => {
    expect(await post({ admin_id: "" })).toBe(400);
    expect(await post({ admin_id: 3 })).toBe(400);
    expect(fake.db.orders[0].admin_id).toBe("a-admin1");
  });

  it("没带 admin_id 的保存不碰它", async () => {
    expect(await post({ location: "akaad" })).toBe(200);
    expect(fake.db.orders[0]).toMatchObject({ admin_id: "a-admin1", location: "akaad" });
  });
});

// 2026-11-27 用户定的：改这一单是谁的 = 原来那个记错了，客人在新的那个人的聊天里。
// 「谁的客人」跟着挪：补上新的；旧的手上没这个人别的单了就撤掉，有就留着
describe("改是谁的单，「谁的客人」跟着挪", () => {
  function seed(otherOrders: any[] = [], primary: string | null = "a-admin2") {
    fake = createFakeSupabase({
      admins: [
        { id: "a-admin1", name: "Admin1" },
        { id: "a-admin2", name: "admin2" },
      ],
      app_settings: primary ? [{ key: "primary_admin_id", value: primary }] : [],
      orders: [{ id: "o1", customer_id: "p-melody", admin_id: "a-admin2" }, ...otherOrders],
      person_contacts: [{ person_id: "p-melody", admin_id: "a-admin2" }],
    });
    (globalThis as any).__fakeSupabase = fake.client;
  }
  const contacts = () =>
    fake.db.person_contacts
      .filter((c: any) => c.person_id === "p-melody")
      .map((c: any) => c.admin_id)
      .sort();

  it("admin2 建错了改成 Admin1：Admin1 补上，admin2 撤掉", async () => {
    seed();
    expect(await post({ admin_id: "a-admin1" })).toBe(200);
    expect(contacts()).toEqual(["a-admin1"]);
  });

  it("**他在 admin2 名下还有别的单：admin2 留着**", async () => {
    seed([{ id: "o2", customer_id: "p-melody", admin_id: "a-admin2" }]);
    expect(await post({ admin_id: "a-admin1" })).toBe(200);
    expect(contacts()).toEqual(["a-admin1", "a-admin2"]);
  });

  it("别的单没写是谁的 = 主要管理员（admin2）的，也算还有", async () => {
    seed([{ id: "o2", customer_id: "p-melody", admin_id: null }]);
    expect(await post({ admin_id: "a-admin1" })).toBe(200);
    expect(contacts()).toEqual(["a-admin1", "a-admin2"]);
  });

  it("别人的单不算：Admin1 的另一单不让 admin2 留下", async () => {
    seed([{ id: "o2", customer_id: "p-other", admin_id: "a-admin2" }]);
    expect(await post({ admin_id: "a-admin1" })).toBe(200);
    expect(contacts()).toEqual(["a-admin1"]);
  });

  it("这一单本来没写是谁的（算 admin2 的）改成 Admin1：照样从 admin2 挪过来", async () => {
    seed();
    fake.db.orders[0].admin_id = null;
    expect(await post({ admin_id: "a-admin1" })).toBe(200);
    expect(contacts()).toEqual(["a-admin1"]);
  });

  it("改成原来那个人：什么都不撤", async () => {
    seed();
    expect(await post({ admin_id: "a-admin2" })).toBe(200);
    expect(contacts()).toEqual(["a-admin2"]);
  });
});
