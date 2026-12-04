import { describe, expect, it } from "vitest";
import {
  change,
  daySummary,
  lastYearRange,
  lastYearSummary,
  lastYearWindows,
  sameDayLastYear,
  startingOn,
  type DayOrder,
} from "./daySummary";
import { parseSeasonKey } from "./season";

// 2026-11-26 是周四；这周一 = 11-23；A 区 26-27 季从 2026-10-01 开始
const o = (days: string[], amount: number, male: number, female: number, status = "created"): DayOrder => ({
  demand_days: days,
  amount,
  male_count: male,
  female_count: female,
  status,
});

describe("daySummary", () => {
  const orders = [
    o(["2026-11-26", "2026-11-27"], 200, 1, 1), // 这天开始
    o(["2026-11-25", "2026-11-26"], 100, 2, 0), // 前一天开始、这天还在滑
    o(["2026-11-20"], 50, 0, 1), // 上周，本月
    o(["2026-10-05"], 30, 1, 0), // 本季上个月
    o(["2026-11-27"], 999, 3, 3), // 第二天才开始：哪儿都不算
    o(["2026-11-26"], 500, 4, 4, "cancelled"), // 取消：人和钱都不算
    o(["2026-11-26"], 70, 1, 0, "unconfirmed"), // 未确认：同上
  ];
  const s = daySummary(orders, "2026-11-26");

  it("几男几女 = 这天在滑的，前一天开始的也算", () => {
    expect(s).toMatchObject({ male: 3, female: 1 });
  });

  it("这天的单 = 这天在滑的所有单，钱按天摊（两天 $200 → $100，两天 $100 → $50）", () => {
    expect(s.day).toEqual({ count: 2, amount: 150 });
  });

  it("摊出零头按分取整：三天 $100 → $33.33", () => {
    expect(daySummary([o(["2026-11-25", "2026-11-26", "2026-11-27"], 100, 1, 0)], "2026-11-26").day).toEqual({
      count: 1,
      amount: 33.33,
    });
  });

  it("截至这天：本周 / 本月 / 本季，不含后一天的", () => {
    expect(s.weekToDate).toEqual({ count: 2, amount: 300 });
    expect(s.monthToDate).toEqual({ count: 3, amount: 350 });
    expect(s.seasonToDate).toEqual({ count: 4, amount: 380 });
  });

  it("季按这天自己算：B 区季的一天不会把A 区的单算进来", () => {
    const au = daySummary([o(["2026-05-01"], 10, 1, 0), o(["2026-07-02"], 20, 1, 0)], "2026-07-02");
    expect(au.seasonToDate).toEqual({ count: 1, amount: 20 });
  });
});

// 去年同期：往回推 364 天（整 52 周），按周几对齐，不按日历日期
describe("去年同期", () => {
  const dow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

  it("2026-12-06（周日）对的是 2025-12-07（周日），不是 2025-12-06（周六）", () => {
    expect(sameDayLastYear("2026-12-06")).toBe("2025-12-07");
    expect(dow("2026-12-06")).toBe(0);
    expect(dow("2025-12-07")).toBe(0);
  });

  it("隔一个闰年也还是同一个周几（2028-03-01 → 2027-03-03）", () => {
    expect(sameDayLastYear("2028-03-01")).toBe("2027-03-03");
    expect(dow("2027-03-03")).toBe(dow("2028-03-01"));
  });

  it("周 / 月 / 季的区间：周从周一到那天，月是去年同一个月，季是去年同一边的上一季", () => {
    expect(lastYearWindows("2026-12-06")).toEqual({
      day: "2025-12-07",
      week: ["2025-12-01", "2025-12-07"],
      month: ["2025-12-01", "2025-12-07"],
      season: ["2025-10-01", "2025-12-07"],
    });
  });

  it("往回推 364 天跨进了下个月 / 下一季：月截到去年那个月的月底，季截到季末", () => {
    // 2026-12-31 往回 364 天是 2026-01-01：月还是比 2025 年 12 月，不是拿一月比
    expect(lastYearWindows("2026-12-31").month).toEqual(["2025-12-01", "2025-12-31"]);
    // 2027-05-31 往回 364 天是 2026-06-01（B 区季了）：季照样比 25-26 A 区，截到 5/31
    const w = lastYearWindows("2027-05-31");
    expect(w.day).toBe("2026-06-01");
    expect(w.season).toEqual(["2025-10-01", "2026-05-31"]);
  });

  it("去年同期用同一套口径：取消 / 未确认不算，钱按天摊，后一天开始的不算", () => {
    const last = [
      o(["2025-12-07", "2025-12-08"], 200, 1, 1), // 去年同期那天开始
      o(["2025-12-06"], 80, 0, 1), // 去年那周的周六：周里算、那天不算
      o(["2025-11-20"], 50, 1, 0), // 去年同季、上一个月
      o(["2025-12-06"], 500, 4, 4, "cancelled"),
      o(["2025-12-08"], 999, 3, 3), // 去年同期的后一天：哪儿都不算
      o(["2026-12-06"], 70, 1, 0), // 今年的单：去年那几行一概不算
    ];
    const s = lastYearSummary(last, "2026-12-06");
    expect(s).toMatchObject({ male: 1, female: 1 });
    expect(s.day).toEqual({ count: 1, amount: 100 });
    expect(s.weekToDate).toEqual({ count: 2, amount: 280 });
    expect(s.monthToDate).toEqual({ count: 2, amount: 280 });
    expect(s.seasonToDate).toEqual({ count: 3, amount: 330 });
  });

  it("要拉的那一段盖得住这一季每一天的去年同期区间", () => {
    const s = parseSeasonKey("26-27-na")!;
    const r = lastYearRange(s);
    // 2026-10-01 往回 364 天是 2025-10-02（周四），那周周一是 2025-09-29，比去年季初早
    expect(r).toEqual({ from: "2025-09-29", to: "2026-06-01" });
    for (const d of ["2026-10-01", "2026-12-06", "2027-05-31"]) {
      const w = lastYearWindows(d);
      for (const [a, b] of [w.week, w.month, w.season]) {
        expect(a >= r.from && b <= r.to).toBe(true);
      }
    }
  });
});

describe("change", () => {
  it("差值和百分比（取整）", () => {
    expect(change(150, 100)).toEqual({ delta: 50, pct: 50 });
    expect(change(80, 120)).toEqual({ delta: -40, pct: -33 });
  });
  it("去年是 0：没有百分比，不除以 0", () => {
    expect(change(30, 0)).toEqual({ delta: 30, pct: null });
  });
});

describe("startingOn（手机版「今日开始」开关）", () => {
  const o = (id: string, days: string[]) => ({ id, demand_days: days });
  it("只留最早那天是这天的；前一天就开始、这天还在滑的不算", () => {
    const orders = [
      o("starts", ["2026-12-04", "2026-12-05"]),
      o("ongoing", ["2026-12-03", "2026-12-04"]),
      o("later", ["2026-12-06"]),
      // 日期没按顺序存，照样认得出哪天开始
      o("unsorted", ["2026-12-06", "2026-12-04"]),
    ];
    expect(startingOn(orders, "2026-12-04").map((x) => x.id)).toEqual(["starts", "unsorted"]);
  });
  it("不连续的单按最早那天算：中间空出来的那天之后不算「开始」", () => {
    expect(startingOn([o("gap", ["2026-12-24", "2026-12-25", "2026-12-27"])], "2026-12-27")).toEqual([]);
  });
});
