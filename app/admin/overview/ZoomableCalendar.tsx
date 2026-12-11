"use client";

import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import CalendarScroller from "./CalendarScroller";
import { ZoomSelect } from "../ZoomSelect";
import { ZOOM_SLOT_ID } from "@/lib/overviewQuery";
import { widthForBandDays, clampBandDays, SCROLLBAR_ALLOWANCE } from "@/lib/bandDays";


// 纯前端缩放，跟 Google Sheet 右下角调百分比一个作用：订单多的时候缩小看全局。
//
// 这个组件把顶部工具栏（统计数字 + 筛选 + 状态图例）和资源面板一起收下来当 props，
// 传进来的还是 Server Component，只是当 children 用。
//
// 缩放下拉在标题那一行、「筛选」开关旁边（2026-11-26 用户要的：工具栏整个能收起来，
// 缩放不能跟着收）。缩放状态在这儿，标题行是服务端画的，所以 portal 进标题行留的那个空位
// （page.tsx 的 ZOOM_SLOT_ID）。首屏 hydrate 之前那一下没有下拉，不影响别的东西的位置。
//
// 另外注意层级：滚动容器在 zoom 的**外面**。CSS zoom 会把里面所有尺寸一起缩，
// 放里面的话缩到 90% 时容器高度也跟着缩 10%，框就填不满屏幕了。
//
// 日历那块地的宽度 = 「每行几天」算出来的宽度，右边界是硬的，排不下的日子换行而不是横着滚出去。
// 原来右边还有一根拖了改天数的竖条（OutsideRail），2026-12-11 用户说是残留、去掉了；
// 每行几天在设置弹框里改（同一个 cookie）。
export default function ZoomableCalendar({
  toolbar,
  panel,
  bandDays,
  children,
}: {
  toolbar: React.ReactNode;
  panel: React.ReactNode;
  /** 服务端按这个天数切好的段。cookie 里存的值 */
  bandDays: number;
  children: React.ReactNode;
}) {
  const [zoom, setZoom] = useState(100);

  // 标题行里给缩放下拉留的空位。effect 里找：服务端和客户端第一次渲染都不画，不会 hydration 不匹配
  const [zoomSlot, setZoomSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setZoomSlot(document.getElementById(ZOOM_SLOT_ID)), []);

  const scale = zoom / 100;
  const days = clampBandDays(bandDays);

  return (
    <>
      {/* 筛选那排、图例那排竖着叠，每排之间一样的 10（原来是换行的横排、间距 24，
          「标题 → 筛选」十来像素、「筛选 → 图例」二十几，上下不匀 —— 2026-12-11 用户说距离奇怪） */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 10,
          margin: "10px 0 14px",
        }}
      >
        {toolbar}
      </div>
      {zoomSlot && createPortal(<ZoomSelect value={zoom} onChange={setZoom} />, zoomSlot)}

      <div style={{ display: "flex", gap: 0, alignItems: "flex-start" }}>
        {panel}
        {/* flex:1 + maxWidth 一起用，两种情况都对：
            · 这么多天放得下 → 宽度正好是这些天铺开的宽度，右边界是硬的，横着滚不出去
            · 放不下（比如四周一行）→ 撑满可用宽度，日历在里面横着滚 */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            maxWidth: widthForBandDays(days) * scale + SCROLLBAR_ALLOWANCE,
          }}
        >
          <CalendarScroller>
            <div style={{ zoom: `${zoom}%` }}>{children}</div>
          </CalendarScroller>
        </div>
      </div>
    </>
  );
}
