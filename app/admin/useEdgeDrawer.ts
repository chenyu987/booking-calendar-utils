"use client";

import { useEffect, useRef } from "react";
import { MOBILE_BREAKPOINT } from "@/lib/adminMobile";
import { EDGE_PX, settleDrawer } from "@/lib/edgeDrawer";
import { lockAxis } from "@/lib/swipeDay";

// 手机上导航抽屉跟着手指拉开 / 推回（2026-12-05 用户要的，照手机版 Claude）：
// - 抽屉收着：从屏幕最左边 EDGE_PX 以内按下往右拖，抽屉跟着手指出来，遮罩跟着变暗
// - 抽屉开着：在任何地方往左拖，抽屉跟着手指回去
// 松手按 settleDrawer 定开还是收，交回 React 的 drawerOpen（CSS 的 transition 接着把剩下那段用完）。
//
// 拖的过程是命令式改 DOM（transform / visibility / 遮罩的 display、opacity）：松手那一刻全撤掉，交给 data-open 那套 CSS（CLAUDE.md）。
// touchmove 要 preventDefault（别让页面横着跟着动），所以自己挂原生监听、passive: false
export function useEdgeDrawer(
  open: boolean,
  setOpen: (v: boolean) => void,
  navRef: React.RefObject<HTMLElement | null>,
  backdropRef: React.RefObject<HTMLElement | null>
) {
  const openRef = useRef(open);
  openRef.current = open;
  const setOpenRef = useRef(setOpen);
  setOpenRef.current = setOpen;

  useEffect(() => {
    let start: { x: number; y: number; open: boolean } | null = null;
    let axis: "x" | "y" | null = null;
    let width = 0;
    let shown = 0;
    let lastX = 0;
    let lastT = 0;
    let velocity = 0;

    const clearInline = () => {
      const nav = navRef.current;
      const b = backdropRef.current;
      if (nav) {
        nav.style.transition = "";
        nav.style.transform = "";
        nav.style.visibility = "";
      }
      if (b) {
        b.style.display = "none"; // 回到 React 写的那个初始值（style={{ display: "none" }}），开着时 CSS 的 !important 压过它
        b.style.opacity = "";
        b.style.position = "";
        b.style.inset = "";
        b.style.zIndex = "";
        b.style.background = "";
      }
    };
    const paint = () => {
      const nav = navRef.current;
      const b = backdropRef.current;
      if (nav) nav.style.transform = `translateX(${shown - width}px)`;
      if (b) b.style.opacity = String(width ? shown / width : 0);
    };

    const onStart = (e: TouchEvent) => {
      start = null;
      axis = null;
      if (window.innerWidth > MOBILE_BREAKPOINT || e.touches.length !== 1) return;
      const t = e.touches[0];
      const isOpen = openRef.current;
      if (!isOpen && t.clientX > EDGE_PX) return;
      start = { x: t.clientX, y: t.clientY, open: isOpen };
      lastX = t.clientX;
      lastT = e.timeStamp;
      velocity = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (!axis) {
        axis = lockAxis(dx, dy);
        if (!axis) return;
        // 方向不对（收着往左、开着往右）或者是竖着滚：这一下不归抽屉
        if (axis === "y" || (start.open ? dx > 0 : dx < 0)) {
          start = null;
          return;
        }
        const nav = navRef.current;
        const b = backdropRef.current;
        if (!nav) {
          start = null;
          return;
        }
        nav.style.transition = "none";
        nav.style.visibility = "visible";
        width = nav.getBoundingClientRect().width || 280;
        if (b) {
          Object.assign(b.style, {
            display: "block",
            position: "fixed",
            inset: "0",
            zIndex: "1000",
            background: "rgba(0,0,0,.35)",
          });
        }
      }
      e.preventDefault();
      const dt = Math.max(1, e.timeStamp - lastT);
      velocity = (t.clientX - lastX) / dt;
      lastX = t.clientX;
      lastT = e.timeStamp;
      shown = Math.max(0, Math.min(width, (start.open ? width : 0) + dx));
      paint();
    };
    const onEnd = () => {
      if (!start || axis !== "x") {
        start = null;
        return;
      }
      start = null;
      const next = settleDrawer(shown, width, velocity);
      // 先把 React 状态定下来再撤内联：撤的那一刻 data-open 已经是对的，CSS transition 从当前位置滑到终点
      const nav = navRef.current;
      if (nav) nav.style.transition = "";
      setOpenRef.current(next);
      requestAnimationFrame(clearInline);
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onEnd);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
      clearInline();
    };
  }, [navRef, backdropRef]);
}
