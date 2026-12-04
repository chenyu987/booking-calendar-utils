// 手机版排期总览左右滑切日期（app/admin/overview/MobileOverview.tsx，2026-12-04）的纯逻辑。
// 放 lib 里是为了能单测：手势判定错了的后果是「竖着滚列表时日期自己跳了」，靠眼睛很难发现。

/** 手指横着挪过这么多像素才算一次滑动 */
export const SWIPE_MIN_PX = 50;
/** 横向位移至少是竖向的这么多倍才算横滑（斜着滚列表不能误触） */
export const SWIPE_RATIO = 2;
/** 手指挪过这么多像素才判断方向：之前的小抖动不算数 */
export const SWIPE_LOCK_PX = 10;

/**
 * 一次手势还没定方向时，按目前挪了多少判断它是横滑还是竖滚。
 * 返回 null = 还挪得太少，再等等；一旦定了，这次手势就不再改（竖滚中途横过来也不切日期）
 */
export function lockAxis(dx: number, dy: number): "x" | "y" | null {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < SWIPE_LOCK_PX && ay < SWIPE_LOCK_PX) return null;
  return ax > ay * SWIPE_RATIO ? "x" : "y";
}

/**
 * 手指抬起时，这一下该切到哪天：+1 = 后一天（往左滑），-1 = 前一天（往右滑），0 = 不切。
 * 只认明显的水平滑动：横向超过 SWIPE_MIN_PX，而且远大于竖向
 */
export function swipeStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_MIN_PX) return 0;
  if (Math.abs(dx) <= Math.abs(dy) * SWIPE_RATIO) return 0;
  return dx < 0 ? 1 : -1;
}

/** 在日历范围里往前 / 往后挪一天；到头了返回 null（不绕回去） */
export function neighborDay(timeline: string[], day: string, step: -1 | 1): string | null {
  const i = timeline.indexOf(day);
  if (i < 0) return null;
  return timeline[i + step] ?? null;
}
