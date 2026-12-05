"use client";

import { useEffect, useRef, type RefObject } from "react";

// 手机上底部弹出的面板（订单详情、新建订单）：按住往下滑就收起来，跟 iPhone 自带的面板一样（2026-12-05 用户要的）。
//
// - 面板内容滚到最顶上时往下拖才算「拖面板」，没到顶就是正常往回滚内容
// - 竖着拖才算，横着滑（持有人踪迹那一行、日期框）不管
// - 松手时拖过 48px，或者往下一甩（拖过 10px 且松手前还在往下走），就整块滑出去再关；不然弹回原位
//   （原来要拖过面板四分之一、至少 90px，2026-12-05 用户嫌路程长：「稍微往下滑一下就能收回去」）
//
// 命令式改了 DOM（transform / transition / 遮罩透明度）：松手弹回时撤掉，滑出去之后面板整个卸载，不留东西（CLAUDE.md）。
// touchmove 要能 preventDefault（拖面板时别让页面跟着滚 / iOS 橡皮筋），所以自己挂原生监听、passive: false
export function useSheetDrag(
  panelRef: RefObject<HTMLElement | null>,
  backdropRef: RefObject<HTMLElement | null>,
  onClose: () => void
) {
  // onClose 常是内联函数、每次渲染都换：放 ref 里，不然每渲染一次监听就重挂一遍、拖到一半被 reset
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    let y0 = 0;
    let x0 = 0;
    let lastY = 0;
    let lastT = 0;
    let vel = 0; // 往下的速度，px/ms，按最近几次 touchmove 平滑
    let tracking = false;
    let dragging = false;
    let closing = false;

    const setOffset = (dy: number) => {
      panel.style.transform = dy > 0 ? `translateY(${dy}px)` : "";
      const b = backdropRef.current;
      if (b) b.style.opacity = dy > 0 ? String(Math.max(0, 1 - dy / panel.offsetHeight)) : "";
    };
    const reset = () => {
      panel.style.transition = "";
      panel.style.transform = "";
      const b = backdropRef.current;
      if (b) {
        b.style.transition = "";
        b.style.opacity = "";
      }
    };

    const onStart = (e: TouchEvent) => {
      if (closing || e.touches.length !== 1) return;
      const t = e.touches[0];
      y0 = lastY = t.clientY;
      x0 = t.clientX;
      lastT = e.timeStamp;
      vel = 0;
      // 内容没滚到顶：这一下是滚内容，不是拖面板
      tracking = panel.scrollTop <= 0;
      dragging = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking || closing) return;
      const t = e.touches[0];
      const dy = t.clientY - y0;
      const dx = t.clientX - x0;
      if (!dragging) {
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 6) {
          tracking = false; // 横着滑，交给里面的东西
          return;
        }
        if (dy < -4 || panel.scrollTop > 0) {
          tracking = false; // 往上推 = 滚内容
          return;
        }
        if (dy < 6) return;
        dragging = true;
        panel.style.transition = "none";
        // 拖面板的时候输入框别还挂着键盘
        (document.activeElement as HTMLElement | null)?.blur?.();
      }
      e.preventDefault();
      const dt = e.timeStamp - lastT;
      if (dt > 0) vel = vel * 0.4 + ((t.clientY - lastY) / dt) * 0.6;
      lastY = t.clientY;
      lastT = e.timeStamp;
      setOffset(Math.max(0, dy - 6));
    };
    const onEnd = (e: TouchEvent) => {
      if (!dragging) {
        tracking = false;
        return;
      }
      dragging = false;
      tracking = false;
      const t = e.changedTouches[0];
      const dy = Math.max(0, (t?.clientY ?? lastY) - y0 - 6);
      // 松手前停住了（最后一次移动隔了 100ms 以上）不算甩
      const flick = vel > 0.3 && e.timeStamp - lastT < 100;
      const ease = "transform .2s cubic-bezier(.2,.8,.2,1)";
      if (dy > 48 || (flick && dy > 10)) {
        closing = true;
        panel.style.transition = ease;
        panel.style.transform = "translateY(100%)";
        const b = backdropRef.current;
        if (b) {
          b.style.transition = "opacity .2s";
          b.style.opacity = "0";
        }
        window.setTimeout(() => closeRef.current(), 200);
      } else {
        panel.style.transition = ease;
        setOffset(0);
        const b = backdropRef.current;
        if (b) b.style.transition = "opacity .2s";
        window.setTimeout(() => {
          if (!dragging && !closing) reset();
        }, 220);
      }
    };

    panel.addEventListener("touchstart", onStart, { passive: true });
    panel.addEventListener("touchmove", onMove, { passive: false });
    panel.addEventListener("touchend", onEnd);
    panel.addEventListener("touchcancel", onEnd);
    return () => {
      panel.removeEventListener("touchstart", onStart);
      panel.removeEventListener("touchmove", onMove);
      panel.removeEventListener("touchend", onEnd);
      panel.removeEventListener("touchcancel", onEnd);
      reset();
    };
  }, [panelRef, backdropRef]);
}
