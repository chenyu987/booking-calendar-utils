"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useScrollbarFade, scrollbarFadeCss } from "./ScrollbarFade";
import { MOBILE_BREAKPOINT } from "@/lib/adminMobile";
import { FILL_BOTTOM_GAP, watchFill } from "./fillViewport";

const STORAGE_KEY = "overview-calendar-scroll";

// 日历自己滚（横竖都是），页面本身不跟着滚——这样滑到十二月去分配时，
// 左边的导航栏和资源列表还在原地，不用滑回来。
//
// 滚动位置存在 sessionStorage 里，特意不用 localStorage：
//   · 刷新页面 / 配完资源跳转回来 → 位置还在原处（sessionStorage 扛得住刷新）
//   · 关掉标签页第二天再进来 → 位置没了，自动跳到"今天"那一列
// 正好是想要的：干活当中不打断，隔天回来不会还停在几个月前的单子上。
export default function CalendarScroller({
  children,
}: {
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const { x, y } = JSON.parse(saved);
        el.scrollLeft = x ?? 0;
        el.scrollTop = y ?? 0;
        return;
      } catch {
        // 存的东西坏了就当没存过，走下面跳今天的逻辑
      }
    }

    // 没有存过位置（新开的标签页）：滚到"今天"那一列，左边留一点点上下文。
    // 用 rect 相对差值来算，不用 offsetLeft/offsetTop——那两个是相对
    // offsetParent 的，这里的 offsetParent 不是滚动容器，算出来会偏。
    const todayCell = el.querySelector<HTMLElement>('[data-today="1"]');
    if (todayCell) {
      const c = el.getBoundingClientRect();
      const t = todayCell.getBoundingClientRect();
      el.scrollLeft += t.left - c.left - el.clientWidth * 0.12;
      el.scrollTop += t.top - c.top;
    }
  }, []);

  // 高度 = 一直长到窗口底下（像 Google Sheet，2026-11-26 用户要的：日历底下不许空一截）。
  // 写的是 height 不是 maxHeight：单子少的时候框也撑到底，竖线、横滚动条都在窗口最下面，
  // 不会在日历半截处收住。什么时候重算见 fillViewport.ts —— 别在这儿再自己挂监听
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return watchFill(el, () => {
      const h = window.innerHeight;
      // 视口偶尔会短暂读成 0（还没布局完），这时候算出来是错的，跳过等下一次回调
      if (!h) return;
      if (window.innerWidth <= MOBILE_BREAKPOINT) {
        // 手机：上面的标题 / 筛选 / 图例就占了大半屏，按「视口剩下多少」算，日历只剩
        // 底下一小截。所以手机上日历高 = 整个视口减掉吸顶的 ☰ 顶栏：
        // 页面往下一推，筛选那些滑出去，日历正好铺满一屏。日历滚到顶再往上推，
        // 手势会接着传给页面（只挡了横向的 overscroll），筛选就回来了
        const bar = document.querySelector<HTMLElement>(".admin-topbar");
        const barH = bar ? bar.getBoundingClientRect().height : 0;
        el.style.height = `${Math.max(240, h - barH - FILL_BOTTOM_GAP)}px`;
        return;
      }
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.height = `${Math.max(240, h - top - FILL_BOTTOM_GAP)}px`;
    });
  }, []);

  // 滚动条的淡出跟资源面板共用一份实现（ScrollbarFade），别再各写各的
  useScrollbarFade(ref);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout>;

    function onScroll() {
      clearTimeout(timer);
      // 滚动事件很密，停下来再存，别每一帧都写一次
      timer = setTimeout(() => {
        sessionStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ x: el!.scrollLeft, y: el!.scrollTop })
        );
      }, 150);
    }
    el.addEventListener("scroll", onScroll);
    return () => {
      el.removeEventListener("scroll", onScroll);
      clearTimeout(timer);
    };
  }, []);

  return (
    <>
      <style>{scrollbarFadeCss("cal-scroll")}</style>
    <div
      ref={ref}
      className="cal-scroll"
      style={{
        overflow: "auto",
        // 日历滑到最左/最右之后，别让这一下继续冒泡成浏览器的「返回上一页」手势。
        // <html> 上也设了一层兜底，但手势多半发生在鼠标悬在日历上的时候，
        // 这里挡住最直接。contain 保留自身的回弹手感，只是不把手势往外传。
        overscrollBehaviorX: "contain",
        // 具体高度挂载后按视口算（见上面的 watchFill），这里给个兜底值防止首帧太高
        height: "70vh",
        // 不留 paddingBottom：横向滚动条本来就在容器内部，再垫一层等于内容和
        // 滚动条之间白空一条，纯浪费高度
        boxSizing: "border-box",
      }}
    >
      {children}
    </div>
    </>
  );
}
