import { supabase } from "@/lib/supabase";
import { editClashReason, type OrderState } from "@/lib/doubleBooking";

// 改订单的状态 / 日子之前问一句：这样改会不会让它配的资源在同一天配给两单。
// 判断在 lib/doubleBooking.ts 的 editClashReason（纯函数，有单测），这里只管查库。
//
// 为什么要这一道：取消的单不占资源（lib/assignment.ts 的 occupiesCard），它那几天能配给别人。
// 于是把它改回「已确认」之类的，就可能撞上别人已经配上的 —— 这是「分配第 3 条」的又一条路，
// 跟拖日期那条一样得在服务端拦。三个改状态的入口（总览浮动条 save-field、批量改状态、
// Order 管理的编辑表单）都调它；Order 管理还能改日子，原来那条路改日子也不查撞，一起拦了。
//
// @param changes 这次要改的那几单：id → 改之后的日子 / 状态（不改的那一项不传）
// @returns 撞了返回一句人话，没撞 / 判断不了（单子没了）返回 null
export async function editClashCheck(
  changes: { id: string; days?: string[]; status?: string }[]
): Promise<string | null> {
  if (changes.length === 0) return null;
  const ids = changes.map((c) => c.id);
  const { data: before, error } = await supabase
    .from("orders")
    .select("id, demand_days, status")
    .in("id", ids);
  if (error) throw new Error(error.message);

  const changed = new Map<string, { before: OrderState; after: OrderState }>();
  for (const c of changes) {
    const b: any = (before ?? []).find((o: any) => o.id === c.id);
    if (!b) continue;
    const was: OrderState = { days: b.demand_days ?? [], status: b.status ?? null };
    changed.set(c.id, { before: was, after: { days: c.days ?? was.days, status: c.status ?? was.status } });
  }
  if (changed.size === 0) return null;

  // 这几单配了哪几个资源
  const { data: mine, error: e2 } = await supabase
    .from("order_assignments")
    .select("resource_id")
    .in("order_id", [...changed.keys()]);
  if (e2) throw new Error(e2.message);
  const resourceIds = [...new Set((mine ?? []).map((r: any) => r.resource_id as string))];
  if (resourceIds.length === 0) return null;

  // 这几个资源上所有的分配（含这几单自己）
  const { data: rows, error: e3 } = await supabase
    .from("order_assignments")
    .select("resource_id, order_id, resources(holder_name), orders(demand_days, status)")
    .in("resource_id", resourceIds);
  if (e3) throw new Error(e3.message);
  const cards = (rows ?? []).map((r: any) => ({
    resourceId: r.resource_id as string,
    holderName: (r.resources?.holder_name ?? null) as string | null,
    orderId: r.order_id as string,
    days: (r.orders?.demand_days ?? []) as string[],
    status: (r.orders?.status ?? null) as string | null,
  }));
  return editClashReason(changed, cards);
}
