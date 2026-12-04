import { describe, expect, it } from "vitest";
import { lockAxis, neighborDay, swipeStep } from "./swipeDay";

describe("swipeStep", () => {
  it("往左滑 = 后一天，往右滑 = 前一天", () => {
    expect(swipeStep(-80, 5)).toBe(1);
    expect(swipeStep(80, -5)).toBe(-1);
  });
  it("挪得太少不算", () => {
    expect(swipeStep(-40, 0)).toBe(0);
  });
  it("竖着滚列表（哪怕带点横向）不切", () => {
    expect(swipeStep(-60, 200)).toBe(0);
    expect(swipeStep(-60, 31)).toBe(0); // 横向不到竖向两倍
    expect(swipeStep(-60, 29)).toBe(1);
  });
});

describe("lockAxis", () => {
  it("小抖动先不定方向", () => {
    expect(lockAxis(3, 4)).toBeNull();
  });
  it("横得明显才算横，其余算竖", () => {
    expect(lockAxis(-30, 5)).toBe("x");
    expect(lockAxis(-15, 12)).toBe("y");
    expect(lockAxis(0, 20)).toBe("y");
  });
});

describe("neighborDay", () => {
  const t = ["2026-12-01", "2026-12-02", "2026-12-03"];
  it("前后一天", () => {
    expect(neighborDay(t, "2026-12-02", 1)).toBe("2026-12-03");
    expect(neighborDay(t, "2026-12-02", -1)).toBe("2026-12-01");
  });
  it("到头不绕回去", () => {
    expect(neighborDay(t, "2026-12-03", 1)).toBeNull();
    expect(neighborDay(t, "2026-12-01", -1)).toBeNull();
  });
});
