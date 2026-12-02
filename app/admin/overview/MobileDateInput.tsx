"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { monthGrid, shiftMonth, shortLabel, todayIso } from "@/lib/dates";

// 手机上选日期：点框弹一张月历，**点哪天就是哪天、当场收起**。
//
// 原生的日期输入框在 iOS 上弹的是系统那张，点了日子还得再点「完成」才回来，
// 一单两个日子就多点两下（2026-12-02 用户说不要）。系统那张拦不住这一步，所以月历自己画。
//
// rangeStart / rangeEnd：把这一单的整段日子淡淡标出来，选结束日的时候看得见从哪天开始。
export default function MobileDateInput({
  label,
  name,
  value,
  min,
  rangeStart,
  rangeEnd,
  today,
  onChange,
  style,
}: {
  /** 也是按钮的 aria-label（测试和读屏靠它） */
  label: string;
  name?: string;
  value: string;
  min?: string;
  rangeStart?: string;
  rangeEnd?: string;
  /** 今天，由外面传（服务端定的那个，跟浏览器时区无关） */
  today?: string;
  onChange: (v: string) => void;
  style: React.CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const shown = value ? shortLabel(value) : null;

  return (
    <>
      <button
        type="button"
        aria-label={label}
        name={name}
        value={value}
        data-m-date={name ?? label}
        onClick={() => setOpen(true)}
        style={{ ...style, textAlign: "left", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
      >
        {shown ? (
          <>
            {shown.date} <span style={{ color: "var(--text-muted)" }}>{shown.weekday}</span>
          </>
        ) : (
          <span style={{ color: "var(--text-faint)" }}>选日期</span>
        )}
      </button>
      {/* 挂到 body 上：这个框常常包在 <label> 里，月历留在里面的话点遮罩 = 点 label = 又点开一次 */}
      {open &&
        createPortal(
          <MonthPicker
            label={label}
            value={value}
            min={min}
            rangeStart={rangeStart}
            rangeEnd={rangeEnd}
            today={today}
            onPick={(d) => {
              onChange(d);
              setOpen(false);
            }}
            onClose={() => setOpen(false)}
          />,
          document.body,
        )}
    </>
  );
}

function MonthPicker({
  label,
  value,
  min,
  rangeStart,
  rangeEnd,
  today,
  onPick,
  onClose,
}: {
  label: string;
  value: string;
  min?: string;
  rangeStart?: string;
  rangeEnd?: string;
  today?: string;
  onPick: (d: string) => void;
  onClose: () => void;
}) {
  const [ym, setYm] = useState((value || min || today || todayIso()).slice(0, 7));
  const [y, m] = ym.split("-");

  // Esc 收起（接了键盘的平板）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div data-m-datalphaker style={{ position: "fixed", inset: 0, zIndex: 1000, display: "flex", alignItems: "flex-end" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.35)" }} />
      <div
        role="dialog"
        aria-label={`选${label}日期`}
        data-ym={ym}
        style={{
          position: "relative",
          width: "100%",
          background: "var(--bg)",
          borderRadius: "14px 14px 0 0",
          padding: "10px 12px calc(14px + env(safe-area-inset-bottom))",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", marginBottom: 6 }}>
          <button type="button" aria-label="上个月" onClick={() => setYm(shiftMonth(ym, -1))} style={navBtn}>
            ‹
          </button>
          <span style={{ flex: 1, textAlign: "center", fontSize: 17, fontWeight: 600 }}>
            {label} · {y}年{Number(m)}月
          </span>
          <button type="button" aria-label="下个月" onClick={() => setYm(shiftMonth(ym, 1))} style={navBtn}>
            ›
          </button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", rowGap: 2 }}>
          {["日", "一", "二", "三", "四", "五", "六"].map((w) => (
            <div key={w} style={{ textAlign: "center", fontSize: 12, color: "var(--text-muted)", padding: "4px 0" }}>
              {w}
            </div>
          ))}
          {monthGrid(ym)
            .flat()
            .map((d, i) => {
              if (!d) return <div key={`x${i}`} />;
              const disabled = !!min && d < min;
              const selected = d === value;
              const inRange = !!rangeStart && !!rangeEnd && d >= rangeStart && d <= rangeEnd;
              return (
                <button
                  key={d}
                  type="button"
                  data-m-day={d}
                  disabled={disabled}
                  onClick={() => onPick(d)}
                  style={{
                    height: 42,
                    border: "none",
                    borderRadius: 8,
                    fontSize: 16,
                    background: selected ? "var(--solid-bg)" : inRange ? "var(--row-tint)" : "none",
                    color: selected ? "var(--on-solid)" : disabled ? "var(--text-faint)" : "var(--text)",
                    opacity: disabled ? 0.4 : 1,
                    fontWeight: d === today ? 700 : 400,
                    // 今天跟手机版日期条一样，橙色外圈
                    outline: d === today && !selected ? "2px solid var(--warn)" : undefined,
                    outlineOffset: -2,
                  }}
                >
                  {Number(d.slice(8))}
                </button>
              );
            })}
        </div>
      </div>
    </div>
  );
}

const navBtn: React.CSSProperties = {
  width: 44,
  height: 36,
  fontSize: 24,
  lineHeight: 1,
  border: "none",
  background: "none",
  color: "var(--text)",
};
