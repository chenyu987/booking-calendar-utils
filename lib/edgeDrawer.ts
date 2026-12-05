// 手机上从屏幕最左边往右滑拉出导航抽屉（2026-12-05 用户要的，照手机版 Claude 那样）的纯逻辑。
// 手势本身在 app/admin/useEdgeDrawer.ts；放 lib 里是为了能单测「松手时开还是收」。

/** 从屏幕左边这么宽以内按下、往右拖，才算拉抽屉。排期总览左右滑切日期从这条线往右才接（MobileOverview） */
export const EDGE_PX = 28;

/**
 * 松手时抽屉开着还是收起来。
 * shown = 抽屉露出来多少像素（0 = 全收，width = 全开）；velocity = 最后一小段手指速度（px/ms，往右为正）。
 * 甩得快按方向走；慢慢拖就看过没过一半
 */
export function settleDrawer(shown: number, width: number, velocity: number): boolean {
  if (velocity > 0.4) return true;
  if (velocity < -0.4) return false;
  return shown > width / 2;
}
