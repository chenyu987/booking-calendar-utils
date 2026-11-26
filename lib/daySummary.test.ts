import { describe, expect, it } from "vitest";
import { daySummary, type DayOrder } from "./daySummary";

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
