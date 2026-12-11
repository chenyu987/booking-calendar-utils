import { describe, it, expect } from "vitest";
import {
  clampBandDays,
  bandDaysForWidth,
  widthForBandDays,
  COL_WIDTH,
  COL_GAP,
  MIN_BAND_DAYS,
  MAX_BAND_DAYS,
  DEFAULT_BAND_DAYS,
} from "./bandDays";

describe("clampBandDays", () => {
  it("卡在 3 到 28 天之间", () => {
    expect(clampBandDays(0)).toBe(MIN_BAND_DAYS);
    expect(clampBandDays(100)).toBe(MAX_BAND_DAYS);
    expect(clampBandDays(11)).toBe(11);
  });

  it("坏值退回原来的四周，不会算出 0 列把渲染卡死", () => {
    expect(clampBandDays(NaN)).toBe(DEFAULT_BAND_DAYS);
  });

  it("不是周的倍数也行 —— 就是要精确到天", () => {
    expect(clampBandDays(11)).toBe(11);
    expect(clampBandDays(17)).toBe(17);
  });
});

describe("bandDaysForWidth", () => {
  const w = (n: number) => n * COL_WIDTH + (n - 1) * COL_GAP;

  it("正好够 n 列就排 n 列", () => {
    expect(bandDaysForWidth(w(5))).toBe(5);
    expect(bandDaysForWidth(w(11))).toBe(11);
  });

  it("差一点点不算：半列宁可空着，也不能把最后一天切一半", () => {
    expect(bandDaysForWidth(w(5) + COL_WIDTH - 1)).toBe(5);
    expect(bandDaysForWidth(w(6))).toBe(6);
  });

  it("多出来不到一列的空隙不影响", () => {
    expect(bandDaysForWidth(w(7) + 40)).toBe(7);
  });

  it("窄到离谱也留 3 天，宽到离谱也就 4 周", () => {
    expect(bandDaysForWidth(10)).toBe(MIN_BAND_DAYS);
    expect(bandDaysForWidth(99999)).toBe(MAX_BAND_DAYS);
  });

  it("跟着缩放走：缩到一半，同样的宽度能多排差不多一倍的天", () => {
    expect(bandDaysForWidth(w(6), 1)).toBe(6);
    // 不是正好 12：列之间的 gap 不跟着翻倍，第 12 列差那 2px
    expect(bandDaysForWidth(w(6), 0.5)).toBe(11);
    expect(bandDaysForWidth(w(12), 0.5)).toBe(23);
  });

  it("缩放是 0 这种坏值不返回 0 列", () => {
    expect(bandDaysForWidth(w(6), 0)).toBe(DEFAULT_BAND_DAYS);
  });
});

describe("widthForBandDays", () => {
  it("跟 bandDaysForWidth 对得上：算出来的宽度正好还排得下这么多天", () => {
    for (const n of [3, 7, 11, 20, 28]) {
      expect(bandDaysForWidth(widthForBandDays(n))).toBe(n);
    }
  });

  it("两头不算 gap", () => {
    expect(widthForBandDays(3)).toBe(3 * COL_WIDTH + 2 * COL_GAP);
  });
});

describe("量不到宽度的时候", () => {
  it("宽度是 0 不能当成「只放得下 3 天」——那是页面没渲染，不是地方小", () => {
    expect(bandDaysForWidth(0)).toBe(DEFAULT_BAND_DAYS);
    expect(bandDaysForWidth(-100)).toBe(DEFAULT_BAND_DAYS);
    expect(bandDaysForWidth(NaN)).toBe(DEFAULT_BAND_DAYS);
  });
});

describe("默认跟上限是两回事", () => {
  it("上限比默认宽 —— 想拖更开可以，但不该一进来就那样", () => {
    expect(MAX_BAND_DAYS).toBeGreaterThan(DEFAULT_BAND_DAYS);
  });

  it("拖得到上限", () => {
    expect(clampBandDays(MAX_BAND_DAYS)).toBe(MAX_BAND_DAYS);
    expect(clampBandDays(MAX_BAND_DAYS + 10)).toBe(MAX_BAND_DAYS);
    expect(bandDaysForWidth(widthForBandDays(MAX_BAND_DAYS))).toBe(MAX_BAND_DAYS);
  });

  it("**兜底一律回默认，不是回上限** —— 一有闪失就摊成一大片最难受", () => {
    expect(clampBandDays(NaN)).toBe(DEFAULT_BAND_DAYS);
    expect(bandDaysForWidth(0)).toBe(DEFAULT_BAND_DAYS);
  });
});
