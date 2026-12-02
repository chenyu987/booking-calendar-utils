"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { change, daySummary, type DayOrder, type Tally } from "@/lib/daySummary";
import { shortLabel } from "@/lib/dates";
import { deltaView, useLastYearSummary, type LastYearOrder } from "./lastYear";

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
//
// **每行底下一行「去年同期」**（2026-12-02）：去年同期那天往回推 364 天、按周几对齐，
// 周 / 月 / 季截至那天，规则和理由在 lib/daySummary.ts。去年的单不在页面手上（一次只读一季），
// 第一次停上来时才去拿（./lastYear.ts，手机版当天小结也用它），拿回来跟今年的单过同一个筛选。
const SHOW_DELAY = 250;
const CARD_WIDTH = 280;
/** 标签那一列（这天在滑 / 本季）的宽 */
const LABEL_WIDTH = 52;

export default function DayHoverCard({
  orders,
  notes,
  matches,
}: {
  orders: DayOrder[];
  /** 每天的备注。日期条上放不下的会被截掉，这里写全文（DayNote 不再挂 title） */
  notes: Map<string, string>;
  /** 去年的单过的筛选：跟 orders 是同一个（筛了谁的单 / 哪个地点，去年也只比这些） */
  matches: (o: LastYearOrder) => boolean;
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
  const { ly, pending } = useLastYearSummary(hover?.day ?? null, matches);
  if (!hover || !s) return null;
  const { date, weekday } = shortLabel(hover.day);
  const cmp = (cur: Tally, prev: Tally | undefined) =>
    pending || !prev ? <Sub value={pending} /> : <Compare cur={cur} prev={prev} />;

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
      {/* 一张 grid：标签 | 值 | 差值 | 百分比。去年那几行（灰字）不带「去年」两个字，值跟今年那行同一列起头，
          差值、百分比各占一列，几行上下对得齐（2026-12-02 用户要的）。灰字就是去年同期（往回 52 周、周几对齐，lib/daySummary.ts），资源上不再写一行说明（用户让去掉的） */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `${LABEL_WIDTH}px max-content max-content max-content`,
          columnGap: 8,
          alignItems: "baseline",
        }}
      >
        <Row label="这天在滑" value={`男 ${s.male} 女 ${s.female}`} />
        {pending || !ly ? (
          <Sub value={pending} />
        ) : ly.male + ly.female === 0 ? (
          <Sub value="去年无" />
        ) : (
          <Sub value={`男 ${ly.male} 女 ${ly.female}`} d={change(s.male + s.female, ly.male + ly.female)} unit="人" />
        )}
        {/* 这天在滑的所有单，钱按天摊（一单三天 $120，这天算 $40） */}
        <Row label="这天" value={fmt(s.day)} />
        {cmp(s.day, ly?.day)}
        <div style={{ gridColumn: "1 / -1", borderTop: "1px solid var(--border)", margin: "5px 0 3px" }} />
        <Row label="本周" value={fmt(s.weekToDate)} />
        {cmp(s.weekToDate, ly?.weekToDate)}
        <Row label="本月" value={fmt(s.monthToDate)} />
        {cmp(s.monthToDate, ly?.monthToDate)}
        <Row label="本季" value={fmt(s.seasonToDate)} />
        {cmp(s.seasonToDate, ly?.seasonToDate)}
      </div>
    </div>,
    document.body
  );
}

function fmt(t: Tally) {
  return `${t.count} 单 · $${t.amount.toLocaleString()}`;
}

/** 去年同期多少、钱差多少。去年这一格没单就写「去年无」，不算百分比 */
function Compare({ cur, prev }: { cur: Tally; prev: Tally }) {
  if (prev.count === 0 && prev.amount === 0) return <Sub value="去年无" />;
  return <Sub value={fmt(prev)} d={change(cur.amount, prev.amount)} unit="$" />;
}

/**
 * 今年那行底下的灰字（去年同期），占 grid 的一整行：标签那格空着，值 | 差值 | 百分比各一格。
 * 差值涨绿跌红（--ok / --danger），持平灰。没有差值（还没拿到 / 去年无）就只有值那一格
 */
function Sub({ value, d, unit }: { value: string | null; d?: ReturnType<typeof change>; unit?: "$" | "人" }) {
  const cell: React.CSSProperties = { fontSize: 11, marginTop: -2, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
  if (!d) {
    return (
      <div data-last-year style={{ display: "contents" }}>
        <span style={{ ...cell, gridColumn: "2 / -1", color: "var(--text-faint)" }}>{value}</span>
      </div>
    );
  }
  const { dir, amount, pct, color } = deltaView(d, unit!);
  return (
    <div data-last-year style={{ display: "contents" }}>
      <span style={{ ...cell, gridColumn: 2, color: "var(--text-faint)" }}>{value}</span>
      <span data-delta={dir} style={{ ...cell, color, fontWeight: 600, textAlign: "right" }}>
        {amount}
      </span>
      <span style={{ ...cell, color, fontWeight: 600, textAlign: "right" }}>
        {pct}
      </span>
    </div>
  );
}

/** 今年那行：标签 | 值（差值、百分比两格空着） */
function Row({ label, value }: { label: string; value: string }) {
  return (
    <>
      <span style={{ gridColumn: 1, color: "var(--text-muted)" }}>{label}</span>
      <span style={{ gridColumn: "2 / -1", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{value}</span>
    </>
  );
}
