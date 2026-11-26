"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { daySummary, type DayOrder, type Tally } from "@/lib/daySummary";
import { shortLabel } from "@/lib/dates";

// 鼠标停在日历顶上某一天的日期格上，底下浮出这一天的小结：
// 这天在滑几男几女、这天几单多少钱（按天摊）、截至这天本周 / 本月 / 本季多少单多少钱。
// 怎么算的全在 lib/daySummary.ts（口径跟顶上那几个流水数字一样）。
//
// 一个组件管整张日历：document 上挂一个 mouseover 代理，认日期格上的 data-day
// （DragMove 也认它），不用给两百多个格子各挂一份。停 250ms 才出来 —— 鼠标从日历上
// 划过去的时候别一路闪。拖着东西（按着键）的时候不出来。
//
// orders 就是顶上统计用的那一批（跟着筛选和类型开关走），所以筛了 Admin1 的单，
// 这里也只数 Admin1 的单。
const SHOW_DELAY = 250;
const CARD_WIDTH = 220;

export default function DayHoverCard({
  orders,
  notes,
}: {
  orders: DayOrder[];
  /** 每天的备注。日期条上放不下的会被截掉，这里写全文（DayNote 不再挂 title） */
  notes: Map<string, string>;
}) {
  const [hover, setHover] = useState<{ day: string; left: number; top: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const cellOf = (t: EventTarget | null) =>
      (t as HTMLElement | null)?.closest?.<HTMLElement>("[data-band-grid] > [data-day]") ?? null;

    function onOver(e: MouseEvent) {
      const cell = cellOf(e.target);
      if (!cell || e.buttons) return;
      if (cell === cellOf(e.relatedTarget)) return; // 在同一格里挪动
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        const r = cell.getBoundingClientRect();
        setHover({
          day: cell.dataset.day!,
          left: Math.max(8, Math.min(r.left, window.innerWidth - CARD_WIDTH - 8)),
          top: r.bottom + 4,
        });
      }, SHOW_DELAY);
    }
    function onOut(e: MouseEvent) {
      const cell = cellOf(e.target);
      if (!cell || cell === cellOf(e.relatedTarget)) return;
      if (timer.current) clearTimeout(timer.current);
      setHover(null);
    }
    // 按下鼠标（开始拖 / 点进去写备注）：收起来，等着要出的也不出了
    function hide() {
      if (timer.current) clearTimeout(timer.current);
      setHover(null);
    }
    // 滚动：已经浮着的那张收起来（位置不对了），**等着要出的照出** —— 位置是出来那一刻现量的。
    // 不然刚打开页面日历自己滚到今天那一下，会把鼠标早就停好的那张掐掉
    function onScroll() {
      setHover((h) => (h ? null : h));
    }
    document.addEventListener("mouseover", onOver);
    document.addEventListener("mouseout", onOut);
    document.addEventListener("mousedown", hide, true);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("mouseover", onOver);
      document.removeEventListener("mouseout", onOut);
      document.removeEventListener("mousedown", hide, true);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, []);

  const s = useMemo(() => (hover ? daySummary(orders, hover.day) : null), [hover, orders]);
  if (!hover || !s) return null;
  const { date, weekday } = shortLabel(hover.day);

  return createPortal(
    <div
      data-day-card={hover.day}
      style={{
        position: "fixed",
        left: hover.left,
        top: hover.top,
        width: CARD_WIDTH,
        zIndex: 60,
        pointerEvents: "none",
        background: "var(--surface)",
        border: "1px solid var(--border-strong)",
        borderRadius: 6,
        boxShadow: "0 4px 16px rgba(0,0,0,0.15)",
        padding: "8px 10px",
        fontSize: 12,
        lineHeight: 1.5,
        color: "var(--text)",
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: 4 }}>
        {date} {weekday}
      </div>
      {notes.get(hover.day) && (
        <div style={{ color: "var(--text-muted)", marginBottom: 4, whiteSpace: "pre-wrap" }}>{notes.get(hover.day)}</div>
      )}
      <Row label="这天在滑" value={`男 ${s.male} 女 ${s.female}`} />
      {/* 这天在滑的所有单，钱按天摊（一单三天 $120，这天算 $40） */}
      <Row label="这天" value={fmt(s.day)} />
      <div style={{ borderTop: "1px solid var(--border)", margin: "5px 0 3px" }} />
      <div style={{ color: "var(--text-faint)", fontSize: 11 }}>截至这天</div>
      <Row label="本周" value={fmt(s.weekToDate)} />
      <Row label="本月" value={fmt(s.monthToDate)} />
      <Row label="本季" value={fmt(s.seasonToDate)} />
    </div>,
    document.body
  );
}

function fmt(t: Tally) {
  return `${t.count} 单 · $${t.amount.toLocaleString()}`;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", gap: 8 }}>
      <span style={{ color: "var(--text-muted)", width: 52, flexShrink: 0 }}>{label}</span>
      <span style={{ fontVariantNumeric: "tabular-nums" }}>{value}</span>
    </div>
  );
}
