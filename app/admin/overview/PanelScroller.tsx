"use client";

import { useLayoutEffect, useRef } from "react";
import { useScrollbarFade, scrollbarFadeCss } from "./ScrollbarFade";
import { FILL_BOTTOM_GAP, watchFill } from "./fillViewport";

// 资源列表自己滚，别把整页撑长。
//
// 资源多了以后（现在 6 张，一个季会更多）面板比视口还高，整页就会出竖向滚动条——
// 那样往下翻看最后一个资源时，右边的日历会跟着一起滚走，跟"日历自己滚、别的不动"
// 正好相反。这里把列表卡在视口内，页面就不滚了。
//
// 只包列表部分：上面的搜索框和筛选条留在外面固定住，不然滚下去就没法搜了。
export default function PanelScroller({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  // 高度按视口剩余实时算，跟 CalendarScroller 同一套（什么时候重算见 fillViewport.ts）。
  // 这里是 maxHeight：资源少的时候清单就那么长，不用撑满
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return watchFill(el, () => {
      const h = window.innerHeight;
      // 视口偶尔会短暂读成 0（还没布局完），这时候算出来是错的，跳过等下一次回调
      if (!h) return;
      // 手机上展开的面板是 position:fixed 浮着的（lib/adminMobile.ts），它跟着视口走、
      // 不跟页面滚 —— 这时再加 scrollY，页面往下滚过一点清单就被压矮一截
      const fixed = el.closest("#resource-panel") as HTMLElement | null;
      const inFixed = !!fixed && getComputedStyle(fixed).position === "fixed";
      const top = el.getBoundingClientRect().top + (inFixed ? 0 : window.scrollY);
      el.style.maxHeight = `${Math.max(200, h - top - FILL_BOTTOM_GAP)}px`;
    });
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
