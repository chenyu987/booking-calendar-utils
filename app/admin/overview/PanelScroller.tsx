"use client";

import { useLayoutEffect, useRef } from "react";
import { useScrollbarFade, scrollbarFadeCss } from "./ScrollbarFade";

// 资源列表自己滚，别把整页撑长。
//
// 资源多了以后（现在 6 张，一个季会更多）面板比视口还高，整页就会出竖向滚动条——
// 那样往下翻看最后一个资源时，右边的日历会跟着一起滚走，跟"日历自己滚、别的不动"
// 正好相反。这里把列表卡在视口内，页面就不滚了。
//
// 只包列表部分：上面的搜索框和筛选条留在外面固定住，不然滚下去就没法搜了。
export default function PanelScroller({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  // 高度按视口剩余实时算，跟 CalendarScroller 一个思路：上面那块（标题/筛选）
  // 高度会变（比如冒出报错、多一行"清除"按钮），写死会算错
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    function fit() {
      const h = window.innerHeight;
      // 视口偶尔会短暂读成 0（还没布局完），这时候算出来是错的，跳过等下一次回调
      if (!h) return;
      // 手机上展开的面板是 position:fixed 浮着的（lib/adminMobile.ts），它跟着视口走、
      // 不跟页面滚 —— 这时再加 scrollY，页面往下滚过一点清单就被压矮一截
      const fixed = el!.closest("#resource-panel") as HTMLElement | null;
      const inFixed = !!fixed && getComputedStyle(fixed).position === "fixed";
      const top = el!.getBoundingClientRect().top + (inFixed ? 0 : window.scrollY);
      el!.style.maxHeight = `${Math.max(200, h - top - 10)}px`;
    }
    fit();
    // 用 ResizeObserver 而不是 window 的 resize 事件：上面那块（标题/筛选/报错）
    // 高度变化时 resize 不会触发，而且程序化改视口尺寸也可能不发 resize
    const ro = new ResizeObserver(fit);
    ro.observe(document.documentElement);
    // 光盯整页不够：收起筛选时清单往上挪了，可整页高度是日历撑的、一点没变，
    // 观察器不响，清单还是展开时算的那个矮高度，底下空出一大截。
    // 所以把清单上面的兄弟（标题、报错、筛选条）也盯上 —— 它们一变高矮就重算
    for (let sib = el.previousElementSibling; sib; sib = sib.previousElementSibling) ro.observe(sib);
    return () => ro.disconnect();
  }, []);

  // 滚的时候显出来，停手一会儿再慢慢淡掉 —— 跟日历那几根同一份实现
  useScrollbarFade(ref);

  return (
    <>
      <style>{scrollbarFadeCss("panel-scroll")}</style>
      <div ref={ref} className="panel-scroll" style={{ overflowY: "auto" }}>
        {children}
      </div>
    </>
  );
}
