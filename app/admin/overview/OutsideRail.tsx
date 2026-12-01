"use client";

import { useRef, useState } from "react";
import {
  clampBandDays,
  dragDelta,
  autoStepSpeed,
  DEFAULT_BAND_DAYS,
  MAX_BAND_DAYS,
  MIN_BAND_DAYS,
} from "@/lib/bandDays";

// 原来它还是「对外页面」那道帘子的手柄（右边挂着「我要租借 / 我有资源」两个资源片，
// 没用到日历最右边时拖它是拉宽拉窄那一栏）。2026-12-01 用户说那一栏没用、去掉了 ——
// 那两个入口从首页进。现在这根条只剩改天数这一个意思，拖哪儿都是改天数。
export default function OutsideRail({
  days,
  zoom,
  liftTop,
  containerRef,
  onPreview,
  onCommit,
}: {
  days: number;
  /** 百分比，日历是 CSS zoom 缩的，一列在屏幕上多宽要跟着换算 */
  zoom: number;
  /** 往上顶多少（工具栏那一行的高度），好让竖条从最顶上贯穿下来 */
  liftTop: number;
  /** 外面拿去量「工具栏能占到哪儿」 */
  containerRef?: React.RefObject<HTMLDivElement | null>;
  /** 拖动中：只改画出来的宽度，不打服务端 */
  onPreview: (days: number) => void;
  /** 松手：写 cookie + 让服务端按新天数重新切段 */
  onCommit: (days: number) => void;
}) {
  const [dragging, setDragging] = useState(false);
  // 压边连续加减的计时器。用 setInterval 不用 requestAnimationFrame：
  // 这里变的是个整数计数器（一秒最多跳二十来下），不是动画，不需要跟刷新率对齐；
  // 而 rAF 在页面不可见时会被浏览器停掉，行为不好预料也没法测
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function beginDrag(e: React.MouseEvent) {
    e.preventDefault();
    const sc = document.querySelector<HTMLElement>(".cal-scroll");
    if (!sc) return;
    setDragging(true);
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    const startX = e.clientX;
    const startDays = days;
    const box = sc.getBoundingClientRect();

    // 压着边连续加减用的：每一跳按「速度 × 这一跳的时长」累加小数天
    let pointerX = startX;
    let auto = 0;
    let lastDays = startDays;
    let lastTs = Date.now();

    function currentDays() {
      return clampBandDays(
        startDays + dragDelta(pointerX - startX, zoom / 100) + Math.trunc(auto)
      );
    }

    function tick() {
      const ts = Date.now();
      const speed = autoStepSpeed(pointerX, box.left, box.right);
      if (speed !== 0) {
        auto += (speed * (ts - lastTs)) / 1000;
        const next = currentDays();
        // 到头了就别再攒了，不然往回拖要先把攒的还回去，像卡住一样
        if (next === MIN_BAND_DAYS || next === MAX_BAND_DAYS) auto = Math.trunc(auto);
        if (next !== lastDays) {
          lastDays = next;
          onPreview(next);
        }
      }
      lastTs = ts;
    }

    function onMove(ev: MouseEvent) {
      pointerX = ev.clientX;
      const next = currentDays();
      if (next === lastDays) return;
      lastDays = next;
      onPreview(next);
    }

    function onUp() {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      if (tickRef.current !== null) clearInterval(tickRef.current);
      tickRef.current = null;
      setDragging(false);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      // 重排只在松手时做一次。放在拖动过程中的话，每变一天就要跑一整轮查询
      // 重画整页，卡不说，重渲染还会把正拖着的这一下打断
      if (lastDays !== startDays) onCommit(lastDays);
    }

    tickRef.current = setInterval(tick, 50);
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  // 双击：在「四周一行」和「一周一行」之间跳。
  // 是「回默认」不是「拉到上限」——上限八周一行，一下摊那么开多半不是想要的
  function toggle() {
    onCommit(clampBandDays(days > 7 ? 7 : DEFAULT_BAND_DAYS));
  }

  return (
    // 整条往上顶到工具栏顶上：竖线从页面标题那一行一路贯到底
    <div
      ref={containerRef}
      className="band-days-handle"
      style={{
        display: "flex",
        alignItems: "stretch",
        alignSelf: "stretch",
        flexShrink: 0,
        marginTop: -liftTop,
      }}
    >
      <div
        onMouseDown={beginDrag}
        onDoubleClick={toggle}
        title="拖它改每行几天（拖到边上压着会一直减）；双击在一周 / 四周之间切"
        style={{
          position: "relative",
          width: 5,
          flexShrink: 0,
          cursor: "col-resize",
          borderLeft: `1px solid ${dragging ? "var(--text-faint)" : "var(--border)"}`,
        }}
      >
        {/* 拖的时候旁边浮一个读数（原来写在帘子顶上那一行，帘子没了挪到这儿） */}
        {dragging && (
          <span
            style={{
              position: "absolute",
              top: liftTop + 8,
              left: 8,
              fontSize: 12,
              fontWeight: 500,
              whiteSpace: "nowrap",
              padding: "2px 8px",
              borderRadius: 4,
              background: "var(--surface-2)",
              border: "1px solid var(--border)",
              color: "var(--text)",
              pointerEvents: "none",
            }}
          >
            每行 {days} 天 · 松手重排
          </span>
        )}
      </div>
    </div>
  );
}
