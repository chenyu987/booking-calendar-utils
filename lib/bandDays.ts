// 日历每行排几天（设置弹框里改，存 cookie）。排不下的日子挤到下一行（不是被藏起来，也不是横着滚出去）。
// 原来日历右边有一根拖了改天数的竖条（OutsideRail），2026-12-11 用户说是残留、去掉了
//
// **精确到天，不是到周。** 一行可以到周三结束、下一行从周四开始；
// 跨着这条缝的单子在上下两行各画一截（渲染那边本来就是按段切的）。
//
// 日历那块地的宽度按天数算（widthForBandDays），右边是一条硬边界 —— 排下的正好铺满，
// 排不下的换行，不会有横向滚动条把日子藏到右边去。

/**
 * 一列一天的宽度 —— **唯一出处**，page.tsx 从这儿 import，别再各写一份。
 * （原来两边各写了个 150，注释里还写着「跟 page.tsx 对齐」靠人记着对齐，
 *   正是本项目栽过四次的那个模式。）
 *
 * 150 → 180：订单色块从三行压成两行之后，横着要放的东西变多了
 * （第一行：姓名·地点 · 状态 · 备注 · 金额）。一天的单子在 150 下已经挤到
 * 没法看，加宽 30px 换来的是每行都放得开。代价是一屏少看两天，
 * 但每行几天本来就是可调的（设置里改）。
 */
export const COL_WIDTH = 180;
export const COL_GAP = 2;

/** 再窄也得看得见几天，不然一行一天就没法看跨天的单子了 */
/** 竖向滚动条的宽度。日历那一格留出这么多，不然竖条一出来就挤出一根横条 */
export const SCROLLBAR_ALLOWANCE = 16;

/**
 * 每段除了实际用到的泳道，底下再空几行 —— 一是留位置拖拽建新单（只有排期总览有），
 * 二是跟下一段隔开。**匹配台那张日历也照这个数**：两条空泳道 + BAND_GAP，
 * 就是「最后一个单子离下一层日历有两个单子那么远」。
 * 各写各的话，两张日历看着就是两个东西 —— 第二份数字和第二份样式是同一个 bug。
 */
export const EXTRA_LANES = 2;
/** 段与段之间再补一点视觉间距，跟上面那几行空泳道加一起就是「隔几个单位」的效果 */
export const BAND_GAP = 12;

export const MIN_BAND_DAYS = 3;
/** 四周一行 —— 没设过、量不到、双击「放回去」，都回到这个数 */
export const DEFAULT_BAND_DAYS = 28;
/** 上限八周。默认跟上限是两回事：默认是「进来先看到什么」，上限只是「最多能拖到哪」 */
export const MAX_BAND_DAYS = 56;

export function clampBandDays(days: number): number {
  if (!Number.isFinite(days)) return DEFAULT_BAND_DAYS;
  return Math.min(MAX_BAND_DAYS, Math.max(MIN_BAND_DAYS, Math.floor(days)));
}

/** n 列铺开来占多宽（列之间有 gap，两头没有） */
/**
 * @param col/gap 列宽和列间距。默认是排期总览那套（180/2）；
 *   **物主/匹配台/返点那三张日历的列窄得多**（PROVIDER_COL_WIDTH 56），
 *   用默认值算出来的边界会宽出三倍。参数化而不是各写一份 ——
 *   第二份数字和第二份样式是同一个 bug
 */
export function widthForBandDays(
  days: number,
  zoom = 1,
  col = COL_WIDTH,
  gap = COL_GAP
): number {
  const n = clampBandDays(days);
  return (n * col + (n - 1) * gap) * zoom;
}

/**
 * 量出来的可用宽度 → 每行排几天。
 * 只数**整列**：半列宽的空隙宁可空着，也不能让最后一天被切一半。
 */
export function bandDaysForWidth(availableCssPx: number, zoom = 1): number {
  if (!Number.isFinite(availableCssPx) || availableCssPx <= 0 || zoom <= 0) {
    // 量出来是 0 说明这块地这会儿根本没渲染（页面在后台标签页、被 display:none
    // 盖着）。这时候**不能**当成「只放得下 3 天」，那会把布局压扁并存下来。
    // 回默认而不是回上限：上限现在是八周，拿它当兜底等于一有闪失就摊成一大片
    return DEFAULT_BAND_DAYS;
  }
  const usable = availableCssPx / zoom;
  return clampBandDays(Math.floor((usable + COL_GAP) / (COL_WIDTH + COL_GAP)));
}
