// 排期总览：鼠标停在某一天的日期格上，浮出这一天的小结（2026-11-26 用户要的）。
//
// 两套口径，各管各的：
//   · **这一天**（几男几女、几单、多少钱）：日期里有这天的单都算，钱按天摊 ——
//     一单三天 $120，这天就是 $40。2026-11-26 用户定的：问的是「这天地点上有多少生意」
//   · **截至这天的周 / 月 / 季**：照搬顶上那几个流水数字（lib/revenue.ts）——
//     一单算在它最早那一天，跨周 / 跨月不拆（countInRange / sumInRange）
// 两边都是取消 / 未确认不算（countsTowardRevenue）。
//
// 「截至这天」的周 / 月 / 季：从那一格的起点算到这天（含）。周一到周日（跟 weekBounds 一样），
// 季按这一天自己落在哪季（lib/season.ts），不看页面上选的是哪季。
import { countInRange, countsTowardRevenue, monthFirstDay, sumInRange, weekBounds, type RevenueOrder } from "./revenue";
import { seasonOf } from "./season";

export type DayOrder = RevenueOrder & {
  male_count?: number | null;
  female_count?: number | null;
};

export type Tally = { count: number; amount: number };

export type DaySummary = {
  /** 这天在滑的人（日期里有这天的单） */
  male: number;
  female: number;
  /** 这天在滑的有几单、钱按天摊下来这天合计多少 */
  day: Tally;
  /** 从这一周 / 这个月 / 这个季的第一天，到这天为止 */
  weekToDate: Tally;
  monthToDate: Tally;
  seasonToDate: Tally;
};

function tally(orders: DayOrder[], from: string, to: string): Tally {
  return { count: countInRange(orders, from, to), amount: sumInRange(orders, from, to) };
}

export function daySummary(orders: DayOrder[], day: string): DaySummary {
  let male = 0;
  let female = 0;
  let count = 0;
  let amount = 0;
  for (const o of orders) {
    if (!countsTowardRevenue(o.status) || !o.demand_days?.includes(day)) continue;
    count += 1;
    male += Number(o.male_count ?? 0);
    female += Number(o.female_count ?? 0);
    // amount 存的是总价（单价 × 天数 × 人数），除以天数就是这一天的
    amount += Number(o.amount ?? 0) / new Set(o.demand_days).size;
  }
  return {
    male,
    female,
    // 摊出来会有零头（$100 三天），按分取整，别显示一长串小数
    day: { count, amount: Math.round(amount * 100) / 100 },
    weekToDate: tally(orders, weekBounds(day).start, day),
    monthToDate: tally(orders, monthFirstDay(day), day),
    seasonToDate: tally(orders, seasonOf(day).start, day),
  };
}
