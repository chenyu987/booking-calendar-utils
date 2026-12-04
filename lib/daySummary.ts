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
//
//
// **去年同期**（2026-12-02 用户要的，lastYearSummary）：同一套口径、同一个函数算，只是换一组区间：
//   · 去年同期那天 = **往回推 364 天（整 52 周）**，按周几对齐、不按日历日期 ——
//     2026-12-06 是周日，对的是 2025-12-07（也是周日），不是 2025-12-06（周六）。
//     活动生意周末和工作日差好几倍，周六拿去比周日，涨跌全是假的
//   · 周：去年同期那天所在的那周，从周一截至那天 —— 周几对齐了，两边正好都是「周一到周 X」
//   · 月：去年**同一个日历月**，从月初截至去年同期那天（那天已经跨进下个月就截到月底）。
//     不能直接拿「去年同期那天所在的月」：2026-12-31 往回 364 天是 2026-01-01，那就成了拿一月比十二月
//   · 季：去年**同一边的上一季**（25-26 A 区比 26-27 A 区），截至去年同期那天，同样不超过季末
import { countInRange, countsTowardRevenue, monthFirstDay, orderStartDay, sumInRange, weekBounds, type RevenueOrder } from "./revenue";
import { seasonFor, seasonOf, type Season } from "./season";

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

/** 一组「截至」区间（含两头）。今年的和去年同期的各一组，用同一个 summarize 算 */
type Windows = { day: string; week: [string, string]; month: [string, string]; season: [string, string] };

function shift(iso: string, delta: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** 去年同期那天：往回推 364 天（整 52 周），周几一定对得上。不按日历日期，理由见文件头 */
export function sameDayLastYear(day: string): string {
  return shift(day, -364);
}

/** 去年同一边的上一季：26-27 A 区 → 25-26 A 区，25-26 B 区 → 24-25 B 区 */
export function seasonLastYear(s: Season): Season {
  return seasonFor(s.region, s.startYear - 1);
}

function windowsFor(day: string): Windows {
  return {
    day,
    week: [weekBounds(day).start, day],
    month: [monthFirstDay(day), day],
    season: [seasonOf(day).start, day],
  };
}

function lastDayOfMonth(firstDay: string): string {
  const d = new Date(`${firstDay}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
}

/** 去年同期的那一组区间（规则见文件头）。导出是为了单测能直接看区间对不对 */
export function lastYearWindows(day: string): Windows {
  const ly = sameDayLastYear(day);
  const monthStart = `${Number(day.slice(0, 4)) - 1}${day.slice(4, 8)}01`;
  const season = seasonLastYear(seasonOf(day));
  const upTo = (end: string) => (ly < end ? ly : end);
  return {
    day: ly,
    week: [weekBounds(ly).start, ly],
    month: [monthStart, upTo(lastDayOfMonth(monthStart))],
    season: [season.start, upTo(season.end)],
  };
}

/**
 * 看某一季里的日子时，去年同期那几行要用到的单 —— 日子跟这一段有重叠的就够。
 * 起点：去年那季季初，或者季初往回推 364 天那一周的周一（早一点的那个，这一周可能跨进上一季）；
 * 终点：季末往回推 364 天
 */
export function lastYearRange(s: Season): { from: string; to: string } {
  const prev = seasonLastYear(s).start;
  const weekStart = weekBounds(sameDayLastYear(s.start)).start;
  return { from: weekStart < prev ? weekStart : prev, to: sameDayLastYear(s.end) };
}

export function daySummary(orders: DayOrder[], day: string): DaySummary {
  return summarize(orders, windowsFor(day));
}

/** 去年同期：同一套口径（同一个 summarize），只换区间 */
export function lastYearSummary(orders: DayOrder[], day: string): DaySummary {
  return summarize(orders, lastYearWindows(day));
}

export type Change = {
  /** 今年 − 去年 */
  delta: number;
  /** 涨跌百分比（取整）；去年是 0 的时候没有意义，null */
  pct: number | null;
};

/** 今年比去年。去年是 0 不算百分比（除以 0），界面上显示「去年无」 */
export function change(cur: number, prev: number): Change {
  const delta = Math.round((cur - prev) * 100) / 100;
  return { delta, pct: prev === 0 ? null : Math.round(((cur - prev) / prev) * 100) };
}

function summarize(orders: DayOrder[], w: Windows): DaySummary {
  const day = w.day;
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
    weekToDate: tally(orders, ...w.week),
    monthToDate: tally(orders, ...w.month),
    seasonToDate: tally(orders, ...w.season),
  };
}

// 手机版「今日开始」开关（2026-12-04 用户要的）：只留**这天开始**的单 —— 日期里最早那天就是这天。
// 前一天就开始、今天还在滑的不算；不连续的单（24、25、27）按最早那天算，跟流水归属同一把尺（orderStartDay）。
// 取消的照留：列表本来就显示取消的单，开关只管「哪天开始」，不管状态
export function startingOn<T extends { demand_days?: string[] | null }>(orders: T[], day: string): T[] {
  return orders.filter((o) => orderStartDay(o) === day);
}
