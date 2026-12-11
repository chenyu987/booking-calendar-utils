"use client";

import { useState } from "react";

// 日历的缩放下拉（排期总览、Match、Referral 三张日历共用一份）。
// 纯前端，跟 Google Sheet 右下角调百分比一个作用：订单多的时候缩小看全局；
// 手机上尤其要用 —— 100% 一屏只看得到两三天。
// 2026-12-02 用户要多几档：往小加到 25%（手机上一屏看更多天），中间补细，往大加到 300%
export const ZOOM_LEVELS = [25, 33, 40, 50, 60, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300];

// 长相（2026-12-11 用户嫌原生下拉丑）：一个胶囊「− 100% +」，高度圆角跟排期总览的「筛选」按钮一样（32 / 16）。
// 减号加号一档一档走 ZOOM_LEVELS；中间的百分比底下铺着一个透明的原生下拉（跟 AdminSwitcher 一个做法），
// 点它还能直接跳到某一档 —— 手机上弹系统选择轮，键盘、读屏、测试（selectOption）都照旧认 select
export function ZoomSelect({ value, onChange }: { value: number; onChange: (z: number) => void }) {
  const i = ZOOM_LEVELS.indexOf(value);
  const prev = i > 0 ? ZOOM_LEVELS[i - 1] : null;
  const next = i >= 0 && i < ZOOM_LEVELS.length - 1 ? ZOOM_LEVELS[i + 1] : null;
  const step = (z: number | null, label: string, d: string) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={z === null}
      onClick={() => z !== null && onChange(z)}
      style={{
        width: 28,
        height: "100%",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        border: "none",
        background: "none",
        padding: 0,
        color: z === null ? "var(--text-faint)" : "var(--text-muted)",
        opacity: z === null ? 0.4 : 1,
        cursor: z === null ? "default" : "pointer",
      }}
    >
      <svg aria-hidden width="12" height="12" viewBox="0 0 12 12">
        <path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </button>
  );
  return (
    <span
      title="缩放日历"
      style={{
        display: "inline-flex",
        alignItems: "center",
        height: 32,
        boxSizing: "border-box",
        border: "1px solid var(--border)",
        borderRadius: 16,
        background: "var(--surface-2)",
        overflow: "hidden",
        flexShrink: 0,
      }}
    >
      {step(prev, "缩小", "M2.5 6h7")}
      <label
        style={{
          position: "relative",
          minWidth: 44,
          height: "100%",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 13,
          fontWeight: 500,
          fontVariantNumeric: "tabular-nums",
          color: "var(--text)",
          borderLeft: "1px solid var(--border)",
          borderRight: "1px solid var(--border)",
          padding: "0 6px",
          cursor: "pointer",
        }}
      >
        <span aria-hidden>{value}%</span>
        <select
          aria-label="缩放"
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            opacity: 0,
            cursor: "pointer",
            // 16px：iOS 上字号小于 16 的下拉一点就整页放大
            fontSize: 16,
          }}
        >
          {ZOOM_LEVELS.map((z) => (
            <option key={z} value={z}>
              {z}%
            </option>
          ))}
        </select>
      </label>
      {step(next, "放大", "M2.5 6h7M6 2.5v7")}
    </span>
  );
}

/**
 * 给服务端渲染的日历套一层缩放：下拉在上面，滚动容器在 zoom 的**外面**
 * （跟排期总览一个层级 —— 放里面的话容器尺寸也跟着缩）。
 */
export function ZoomBox({ scrollStyle, children }: { scrollStyle: React.CSSProperties; children: React.ReactNode }) {
  const [zoom, setZoom] = useState(100);
  return (
    <>
      <div style={{ margin: "0 0 8px" }}>
        <ZoomSelect value={zoom} onChange={setZoom} />
      </div>
      <div style={scrollStyle}>
        <div style={{ zoom: `${zoom}%` }}>{children}</div>
      </div>
    </>
  );
}
