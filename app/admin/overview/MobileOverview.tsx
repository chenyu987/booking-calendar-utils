"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { OverviewModel } from "@/lib/overviewModel";
import { displayName } from "@/lib/person";
import { formatParty } from "@/lib/party";
import { computeNeed, formatNeed } from "@/lib/assignment";
import { formatDayRanges, isWeekend, shortLabel } from "@/lib/dates";
import { isPeakDate } from "@/lib/peakDates";
import { statusColor, STATUS_LABELS } from "@/lib/orderStatus";
import { isUnknownLocation } from "@/lib/locations";
import { MOBILE_BREAKPOINT } from "@/lib/adminMobile";
import { daySummary, type DayOrder, type Tally } from "@/lib/daySummary";
import MobileOrderSheet from "./MobileOrderSheet";
import MobileNewOrderSheet from "./MobileNewOrderSheet";
import type { DayPrices } from "@/lib/pricing";
import type { ItemMode } from "@/lib/itemMode";
import type { Admin } from "@/lib/admins";

// 排期总览的**手机版**（屏宽 ≤ 768，见 useIsMobile.ts）。
//
// 桌面那张「日期 × 色块」的日历是给大屏 + 鼠标设计的：一列 150px，手机一屏只放得下两天，
// 色块里的字小到看不清，点、拖都对不准。手机上真正要干的是：看某一天有哪些单、
// 点开一单改状态 / 金额 / 备注、分配、建新单（2026-12-01 用户定的）。所以换一种排法：
//   · 顶上一条横滑的日期条，每天带「几单 / 有没有没配齐的」
//   · 下面竖着列**这一天在滑的**所有单子，一单一张大卡片
//   · 点卡片从底下弹出详情面板（MobileOrderSheet）
//
// 数据跟桌面版是同一份模型（lib/overviewModel.ts 的 buildOverview，OverviewBoard 算好传下来），
// 筛选、实时更新、Alpha / Beta 开关全都照样生效 —— 这里只是另一种画法，不另算一遍。
// 选中哪天放地址栏 ?day=（replaceState，不回服务端），刷新 / 分享还是这天。

const SUM_OPEN_KEY = "m_day_summary_open";

export default function MobileOverview({
  model,
  today,
  filters,
  newOrder,
  itemMode,
  admins,
  primaryAdminId,
}: {
  model: OverviewModel;
  today: string;
  /** 建单要的：当前身份（没选不给建）、默认单价 */
  newOrder: { adminId: string | null; dayPrices: DayPrices };
  itemMode: ItemMode;
  /** 详情里「谁的单」下拉 */
  admins: Admin[];
  primaryAdminId: string | null;
  /** 筛选那一排（服务端画的；标题旁「筛选」按钮收起 / 展开它） */
  filters: React.ReactNode;
}) {
  const sp = useSearchParams();
  const { timeline, withDays, assignedTo, noteByDay } = model;

  // 每天几单、几单没配齐（日期条上的小字和红点）
  const perDay = useMemo(() => {
    const m = new Map<string, { count: number; open: number }>();
    for (const o of withDays as any[]) {
      const need = computeNeed(o, assignedTo.get(o.id) ?? []);
      const counts = !["cancelled", "unconfirmed"].includes(o.status);
      for (const d of o.demand_days as string[]) {
        const cur = m.get(d) ?? { count: 0, open: 0 };
        cur.count += 1;
        if (counts && !need.isComplete) cur.open += 1;
        m.set(d, cur);
      }
    }
    return m;
  }, [withDays, assignedTo]);

  // 默认看哪天：地址栏上的 → 今天（在日历范围里的话）→ 第一个有单子的日子 → 日历第一天
  const fallbackDay =
    (timeline.includes(today) && today) ||
    timeline.find((d) => perDay.has(d)) ||
    timeline[0] ||
    today;
  const urlDay = sp.get("day");
  const [day, setDay] = useState(urlDay && timeline.includes(urlDay) ? urlDay : fallbackDay);

  function pickDay(d: string) {
    setDay(d);
    const next = new URLSearchParams(window.location.search);
    next.set("day", d);
    window.history.replaceState(null, "", `${window.location.pathname}?${next}`);
  }

  // 选中的那天滚到日期条中间（首屏、点了以后都是）
  const stripRef = useRef<HTMLDivElement>(null);
  const firstScroll = useRef(true);
  useEffect(() => {
    const strip = stripRef.current;
    const el = strip?.querySelector<HTMLElement>(`[data-m-day="${day}"]`);
    if (!strip || !el) return;
    strip.scrollTo({ left: el.offsetLeft - strip.clientWidth / 2 + el.clientWidth / 2, behavior: firstScroll.current ? "instant" : "smooth" });
    firstScroll.current = false;
  }, [day]);

  // 这一天在滑的单子：先开始的排前面，同一天开始的按名字
  const dayOrders = useMemo(
    () =>
      (withDays as any[])
        .filter((o) => (o.demand_days as string[]).includes(day))
        .sort((a, b) => {
          const sa = [...a.demand_days].sort()[0];
          const sb = [...b.demand_days].sort()[0];
          if (sa !== sb) return sa < sb ? -1 : 1;
          // 不用 localeCompare：中英文名字混排时服务端（Node）和浏览器排出来的顺序不一样，hydration 对不上
          const na = displayName(a.customers);
          const nb = displayName(b.customers);
          return na < nb ? -1 : na > nb ? 1 : 0;
        }),
    [withDays, day]
  );

  // 几单没配齐（取消 / 未确认的不算）
  const openCount = useMemo(
    () =>
      dayOrders.filter(
        (o) => !["cancelled", "unconfirmed"].includes(o.status) && !computeNeed(o, assignedTo.get(o.id) ?? []).isComplete
      ).length,
    [dayOrders, assignedTo]
  );
  // 这天小结（在滑几男几女、这天几单多少钱、截至这天本周 / 本月 / 本季）：
  // 跟电脑版鼠标停在日期格上那个资源（DayHoverCard）同一份算法，lib/daySummary.ts，两边的数一样
  const sum = useMemo(() => daySummary(withDays as DayOrder[], day), [withDays, day]);
  // 小结展开没有：首屏一律收着（服务端不知道 localStorage），挂上以后按这台手机记的来
  const [sumOpen, setSumOpen] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(SUM_OPEN_KEY) === "1") setSumOpen(true);
    } catch {}
  }, []);

  // 点开的那一单（底部详情面板）
  const [openId, setOpenId] = useState<string | null>(null);
  const closeSheet = useCallback(() => setOpenId(null), []);
  const [creating, setCreating] = useState(false);

  const label = shortLabel(day);
  const dayNote = noteByDay.get(day);

  return (
    <div data-mobile-overview style={{ marginTop: 8 }}>
      <div style={{ marginBottom: 8 }}>{filters}</div>

      {/* 日期条黏在顶上。窄屏有那条 45px 的顶栏（lib/adminMobile.ts），黏在它下面；
          手机横过来比 768 宽时没有顶栏，黏在最顶上。必须走 dangerouslySetInnerHTML（CLAUDE.md） */}
      <style
        dangerouslySetInnerHTML={{
          __html: ".m-day-strip{top:0}@media (max-width:" + MOBILE_BREAKPOINT + "px){.m-day-strip{top:45px}}" +
            // 小结那个 <details> 不要浏览器自带的小三角（右边自己写了「▾ / 收起」）
            ".m-sum-head::-webkit-details-marker{display:none}" +
            // 持有人踪迹那一行横着滑，不要滚动条（iOS Safari 认这个，不认 scrollbar-width）
            ".m-trace::-webkit-scrollbar{display:none}",
        }}
      />
      <div
        ref={stripRef}
        className="m-day-strip"
        style={{
          position: "sticky",
          zIndex: 5,
          display: "flex",
          gap: 6,
          overflowX: "auto",
          padding: "8px 2px",
          margin: "0 -2px",
          background: "var(--bg)",
          borderBottom: "1px solid var(--border)",
          scrollbarWidth: "none",
        }}
      >
        {timeline.map((d) => {
          const { date, weekday } = shortLabel(d);
          const info = perDay.get(d);
          const selected = d === day;
          const peak = isPeakDate(d);
          return (
            <button
              key={d}
              type="button"
              data-m-day={d}
              onClick={() => pickDay(d)}
              style={{
                flex: "0 0 auto",
                width: 54,
                padding: "6px 0",
                borderRadius: 10,
                border: selected ? "1px solid var(--solid-bg)" : "1px solid var(--border)",
                background: selected ? "var(--solid-bg)" : peak ? "var(--peak-bg)" : "var(--surface-2)",
                color: selected ? "var(--on-solid)" : peak ? "var(--peak)" : isWeekend(d) ? "var(--warn)" : "var(--text)",
                textAlign: "center",
                position: "relative",
                outline: d === today && !selected ? "2px solid var(--text)" : undefined,
                outlineOffset: -2,
              }}
            >
              <div style={{ fontSize: 11, opacity: 0.85 }}>{weekday}</div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{date}</div>
              <div style={{ fontSize: 11, opacity: 0.85, minHeight: 14 }}>{info ? `${info.count}单` : ""}</div>
              {info && info.open > 0 && (
                <span
                  aria-label="有没配齐的"
                  style={{
                    position: "absolute",
                    top: 4,
                    right: 5,
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    background: "var(--danger)",
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* 当天小结 */}
      <div style={{ padding: "10px 2px 6px", display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontSize: 17, fontWeight: 600 }}>
          {label.date} {label.weekday}
          {day === today ? " · 今天" : ""}
        </span>
        {openCount > 0 && (
          <span style={{ fontSize: 13, color: "var(--warn)", fontWeight: 500 }}>{openCount} 单没配齐</span>
        )}
      </div>
      {/* 这天的数。手机上没有「鼠标停上去」，所以放在这儿；平时收着只露一行（这天几单多少钱、几男几女），
          点开才有截至这天的本周 / 本月 / 本季（2026-12-01 用户要的：想看的时候再看）。
          原生 <details>，开没开这台手机记在 localStorage（每台各记各的，读不到就当收着） */}
      <details
        data-m-day-summary
        open={sumOpen}
        onToggle={(e) => {
          const open = (e.currentTarget as HTMLDetailsElement).open;
          setSumOpen(open);
          try {
            localStorage.setItem(SUM_OPEN_KEY, open ? "1" : "0");
          } catch {}
        }}
        style={{
          margin: "0 0 10px",
          borderRadius: 10,
          border: "1px solid var(--border)",
          background: "var(--surface-2)",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <summary
          className="m-sum-head"
          style={{
            listStyle: "none",
            cursor: "pointer",
            padding: "9px 12px",
            display: "flex",
            gap: 14,
            flexWrap: "wrap",
            alignItems: "baseline",
            fontSize: 14,
          }}
        >
          <span>
            {/* 不写「这天」：上面标题就是这一天的日期 */}
            <b>{sum.day.count}</b> 单 · <b>${sum.day.amount.toLocaleString()}</b>
          </span>
          <span>
            男 <b>{sum.male}</b> 女 <b>{sum.female}</b>
          </span>
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 12, color: "var(--text-faint)" }}>{sumOpen ? "收起 ▴" : "更多 ▾"}</span>
        </summary>
        <div style={{ padding: "0 12px 10px" }}>
          <div style={{ fontSize: 11, color: "var(--text-faint)", margin: "0 0 4px" }}>截至这天</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            <SumTile label="本周" t={sum.weekToDate} />
            <SumTile label="本月" t={sum.monthToDate} />
            <SumTile label="本季" t={sum.seasonToDate} />
          </div>
        </div>
      </details>
      {dayNote && (
        <div style={{ fontSize: 13, color: "var(--text-muted)", padding: "0 2px 6px" }}>📌 {dayNote}</div>
      )}

      {/* 当天的单子 */}
      <div style={{ display: "flex", flexDirection: "column", gap: 5, paddingBottom: 90 }}>
        {dayOrders.length === 0 && (
          <p style={{ color: "var(--text-muted)", fontSize: 14, padding: "24px 0", textAlign: "center" }}>这天没有单子</p>
        )}
        {dayOrders.map((o) => (
          <OrderCard
            key={o.id}
            o={o}
            day={day}
            cards={assignedTo.get(o.id) ?? []}
            note={model.instantEditors[o.id]?.note ?? ""}
            onOpen={() => setOpenId(o.id)}
          />
        ))}
      </div>

      {/* 建单：右下角的圆按钮（左下角是 Next 开发模式的徽标，正式站没有） */}
      <button
        type="button"
        data-m-new-btn
        aria-label="新建订单"
        onClick={() => setCreating(true)}
        style={{
          position: "fixed",
          right: 18,
          bottom: "calc(20px + env(safe-area-inset-bottom))",
          zIndex: 900,
          width: 56,
          height: 56,
          borderRadius: "50%",
          border: "none",
          background: "var(--solid-bg)",
          color: "var(--on-solid)",
          fontSize: 30,
          lineHeight: 1,
          boxShadow: "0 4px 14px rgba(0,0,0,.25)",
        }}
      >
        ＋
      </button>
      {creating && (
        <MobileNewOrderSheet
          initialDay={day}
          admins={admins}
          adminId={newOrder.adminId}
          itemMode={itemMode}
          dayPrices={newOrder.dayPrices}
          onClose={() => setCreating(false)}
          onCreated={(id, start) => {
            setCreating(false);
            if (timeline.includes(start)) pickDay(start);
            // 建完直接打开它：接着就能分配。被筛选挡掉的话面板自己会关（找不到这一单）
            setOpenId(id);
          }}
        />
      )}

      {openId && <MobileOrderSheet orderId={openId} model={model} admins={admins} primaryAdminId={primaryAdminId} today={today} itemMode={itemMode} dayPrices={newOrder.dayPrices} onClose={closeSheet} />}
    </div>
  );
}

function OrderCard({
  o,
  day,
  cards,
  note,
  onOpen,
}: {
  o: any;
  day: string;
  cards: any[];
  note: string;
  onOpen: () => void;
}) {
  const c = statusColor(o.status);
  const need = computeNeed(o, cards);
  const days = [...(o.demand_days as string[])].sort();
  const nth = days.indexOf(day) + 1;
  const badLocation = isUnknownLocation(o.location);
  const inactive = ["cancelled", "unconfirmed"].includes(o.status);
  return (
    <button
      type="button"
      data-m-order={o.id}
      onClick={onOpen}
      // 两行，一屏多看几单（2026-12-01 用户要的）：
      //   名字 地点 ……………… 状态 $金额
      //   分配进度 · 日期（第几天） · 已配的资源 · 备注   ← 一行放不下就省略号
      // 进度里已经带着人数（男0/2），配齐了写「✓ 1男1女」，人数不单独占地方
      style={{
        textAlign: "left",
        width: "100%",
        padding: "7px 10px",
        borderRadius: 8,
        border: `1px solid ${c.border}`,
        borderLeft: `4px solid ${c.border}`,
        background: c.bg,
        color: c.text,
        opacity: inactive ? 0.6 : 1,
        display: "flex",
        flexDirection: "column",
        gap: 2,
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0 }}>
        <span style={{ fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>
          {displayName(o.customers)}
        </span>
        <span style={{ fontSize: 13, color: badLocation ? "var(--danger)" : "inherit", whiteSpace: "nowrap" }}>
          {o.location ?? "（没填地点）"}
        </span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 15, fontWeight: 600, whiteSpace: "nowrap" }}>
          {o.amount != null ? `$${Number(o.amount).toLocaleString()}` : "$?"}
        </span>
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0 }}>
      <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        <span style={{ fontWeight: 500, color: need.isComplete || inactive ? "inherit" : "var(--warn)" }}>
          {need.isComplete ? `✓ ${formatParty(o.male_count, o.female_count)}` : formatNeed(need)}
        </span>
        {" · "}
        {formatDayRanges(days)}
        {days.length > 1 ? `（第${nth}/${days.length}天）` : ""}
        {cards.length > 0 && (
          <span style={{ color: "var(--text-muted)" }}>
            {" · "}
            {cards.map((s: any) => s.holder_name).join("、")}
          </span>
        )}
        {note && (
          <span style={{ color: "var(--text-muted)" }}>
            {" · 📝"}
            {note}
          </span>
        )}
      </div>
        {/* 状态在右下角，金额正下方（2026-12-01 用户要的）；左边那串放不下先省略左边的 */}
        <span style={{ fontSize: 11, padding: "0 5px", borderRadius: 4, border: `1px solid ${c.border}`, whiteSpace: "nowrap", flexShrink: 0 }}>
          {STATUS_LABELS[o.status] ?? o.status}
        </span>
      </div>
    </button>
  );
}

function SumTile({ label, t }: { label: string; t: Tally }) {
  return (
    <div style={{ padding: "6px 8px", borderRadius: 8, background: "var(--surface)", border: "1px solid var(--border)" }}>
      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 600 }}>${t.amount.toLocaleString()}</div>
      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t.count} 单</div>
    </div>
  );
}
