"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { OverviewModel } from "@/lib/overviewModel";
import { displayName } from "@/lib/person";
import { formatParty } from "@/lib/party";
import { computeNeed, formatNeed } from "@/lib/assignment";
import { formatDayRanges, isWeekend, shortLabel } from "@/lib/dates";
import { isPeakDate } from "@/lib/peakDates";
import { statusColor, STATUS_LABELS } from "@/lib/orderStatus";
import { effectiveAdminId, frameColor, frameInnerColor, orderFrame } from "@/lib/orderFrame";
import { isUnknownLocation } from "@/lib/locations";
import { MOBILE_BREAKPOINT } from "@/lib/adminMobile";
import { change, daySummary, startingOn, type DayOrder, type Tally } from "@/lib/daySummary";
import Switch from "@/components/Switch";
import { lockAxis, neighborDay, swipeStep } from "@/lib/swipeDay";
import { EDGE_PX } from "@/lib/edgeDrawer";
import { deltaView, plainNum, useLastYearSummary, type LastYearOrder } from "./lastYear";
import MobileOrderSheet from "./MobileOrderSheet";
import MobileNewOrderSheet from "./MobileNewOrderSheet";
import MobileCustomerHistorySheet from "./MobileCustomerHistorySheet";
import { suppressSelection } from "./suppressSelection";
import type { DayPrices } from "@/lib/pricing";
import type { ItemMode } from "@/lib/itemMode";
import type { Admin } from "@/lib/admins";

// 排期总览的**手机版**（屏宽 ≤ 768，见 useIsMobile.ts）。
//
// 桌面那张「日期 × 色块」的日历是给大屏 + 鼠标设计的：一列 150px，手机一屏只放得下两天，
// 色块里的字小到看不清，点、拖都对不准。手机上真正要干的是：看某一天有哪些单、
// 点开一单改状态 / 金额 / 备注、分配、建新单（2026-12-01 用户定的）。所以换一种排法：
//   · 顶上一条横滑的日期条，每天带「几单」。**不标没配齐的红点**（2026-12-02 用户说的）：
//     资源一般不会那么早配，往后的日子几乎天天都没配齐，红点满屏都是，等于没标
//   · 下面竖着列**这一天在滑的**所有单子，一单一张大卡片
//   · 点卡片从底下弹出详情面板（MobileOrderSheet）
//
// 数据跟桌面版是同一份模型（lib/overviewModel.ts 的 buildOverview，OverviewBoard 算好传下来），
// 筛选、实时更新、Alpha / Beta 开关全都照样生效 —— 这里只是另一种画法，不另算一遍。
// 选中哪天放地址栏 ?day=（replaceState，不回服务端），刷新 / 分享还是这天。

const SUM_OPEN_KEY = "m_day_summary_open";
// 「当天开始」开关开没开，也是这台手机自己记
const START_ONLY_KEY = "m_start_only";

// 当天小结标题那两行（今年 / 去年同期）的列：单数 | · | 金额 | 几男几女。两行用同一份，才对得齐
const HEAD_COUNT: React.CSSProperties = { paddingRight: 4, whiteSpace: "nowrap" };
const HEAD_DOT: React.CSSProperties = { paddingRight: 4 };
const HEAD_AMOUNT: React.CSSProperties = { paddingRight: 14, whiteSpace: "nowrap" };
const HEAD_PEOPLE: React.CSSProperties = { paddingRight: 14, whiteSpace: "nowrap" };
/** 去年同期那行：灰、小一号 */
const HEAD_LAST: React.CSSProperties = { fontSize: 12, color: "var(--text-faint)" };

export default function MobileOverview({
  model,
  today,
  filters,
  newOrder,
  itemMode,
  admins,
  primaryAdminId,
  lastYearMatches,
  deleteAction,
}: {
  model: OverviewModel;
  today: string;
  /** 建单要的：当前身份（没选不给建）、默认单价 */
  newOrder: { adminId: string | null; dayPrices: DayPrices };
  itemMode: ItemMode;
  /** 详情里「谁的单」下拉 */
  admins: Admin[];
  primaryAdminId: string | null;
  /** 去年同期的单过的筛选（跟今年的单同一个，OverviewBoard 给） */
  lastYearMatches: (o: LastYearOrder) => boolean;
  /** 删单（详情面板最底下那个按钮，跟电脑版分配浮动条「删除这单」同一个 Server Action） */
  deleteAction: (formData: FormData) => Promise<void>;
  /** 筛选那一排（服务端画的；标题旁「筛选」按钮收起 / 展开它） */
  filters: React.ReactNode;
}) {
  const sp = useSearchParams();
  const { timeline, withDays, assignedTo, noteByDay } = model;

  // 每天几单（日期条上的小字）
  const perDay = useMemo(() => {
    const m = new Map<string, { count: number }>();
    for (const o of withDays as any[]) {
      for (const d of o.demand_days as string[]) {
        const cur = m.get(d) ?? { count: 0 };
        cur.count += 1;
        m.set(d, cur);
      }
    }
    return m;
  }, [withDays]);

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

  // 左右滑切日期（2026-12-04 用户要的，像原生 app）：左滑后一天、右滑前一天，跟点日期条走同一个 pickDay。
  // 认手势的规矩在 lib/swipeDay.ts（只认明显的横滑，竖着滚列表不误触）。
  // 管的是日期条往下**一直到屏幕底**的整片：标题、小结、单子列表，还有单子少时下面空着的那片
  // （2026-12-04 用户要的：原来只认单子那一块，空白处滑不动）。所以手势挂在 document 上、按按下的位置认，
  // 不挂在某个框上 —— 单子少的时候框只有那么高，下面的空白根本不在任何框里。
  // 不接的：日期条（它自己横着滑）、日期条上面那几行（标题 / 筛选）、顶栏、导航抽屉、右下角 ＋，
  // 以及弹着详情 / 建单面板的时候。
  // 手指拖的时候内容跟着走（命令式改 transform，抬手 / 取消 / 卸载都撤掉，见 CLAUDE.md「命令式改了 DOM」）；
  // 切过去了新的一天从那一侧滑进来（Web Animations，放完不留内联样式）
  // swipeZoneRef 那层不动，只拿它的顶边当「从哪往下算」；挪的是里面那层（swipeRef）
  const swipeZoneRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<HTMLDivElement>(null);
  const swipeLatest = useRef({ day, timeline, pickDay });
  swipeLatest.current = { day, timeline, pickDay };
  /** 刚用过去的方向：下面 useLayoutEffect 换完天以后照它放进场动画 */
  const swipedIn = useRef<-1 | 1 | null>(null);
  /** 详情 / 建单 / 历史面板开着：这时候滑动是在面板里，不切日期（值在下面声明 openId / creating 之后更新） */
  const sheetOpenRef = useRef(false);
  useEffect(() => {
    const zone = swipeZoneRef.current;
    const el = swipeRef.current;
    if (!zone || !el) return;
    const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let start: { x: number; y: number } | null = null;
    let axis: "x" | "y" | null = null;
    const reset = () => {
      el.style.transform = "";
      start = null;
      axis = null;
    };
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      // 两根手指（缩放）不管；最左边 EDGE_PX 是拉导航抽屉的（app/admin/useEdgeDrawer.ts），最右边 20px 留给系统
      if (e.touches.length !== 1 || t.clientX < EDGE_PX || t.clientX > window.innerWidth - 20) return reset();
      // 导航抽屉开着：这时候横滑是推抽屉回去，不是换天
      if (document.querySelector(".admin-nav[data-open]")) return reset();
      if (sheetOpenRef.current) return reset();
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(".m-day-strip, .admin-nav, .admin-nav-backdrop, .admin-topbar, [data-m-new-btn]")) return reset();
      // 日期条底边往上（标题、筛选那几行）不接。日期条是 sticky 的，滚下去以后它的底边就是这片的顶
      const strip = document.querySelector(".m-day-strip");
      const top = Math.max(zone.getBoundingClientRect().top, strip ? strip.getBoundingClientRect().bottom : 0);
      if (t.clientY < top) return reset();
      start = { x: t.clientX, y: t.clientY };
      axis = null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      // 起点记下以后才弹出来的面板（长按出历史：手指按下去那会儿还没有面板）：这一下归面板，作废
      if (sheetOpenRef.current) return reset();
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (!axis) {
        axis = lockAxis(dx, dy);
        // 刚定成横滑：上一次的进场动画还没放完的话先停掉，不然它压着手指拖的位置
        if (axis === "x") for (const a of el.getAnimations()) a.cancel();
      }
      if (axis !== "x") return;
      // 定了是横滑：不让页面跟着竖着滚
      if (e.cancelable) e.preventDefault();
      const { day, timeline } = swipeLatest.current;
      // 到头了（没有前一天 / 后一天）只拖得动一点，像橡皮筋
      const edge = !neighborDay(timeline, day, dx < 0 ? 1 : -1);
      el.style.transform = `translateX(${edge ? dx * 0.25 : dx}px)`;
    };
    const onEnd = (e: TouchEvent) => {
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const wasX = axis === "x";
      reset();
      if (!wasX) return;
      const step = swipeStep(dx, dy);
      const { day, timeline, pickDay } = swipeLatest.current;
      const next = step === 0 ? null : neighborDay(timeline, day, step);
      if (next) {
        swipedIn.current = step === 0 ? null : step;
        pickDay(next);
      } else if (!reduce()) {
        // 没切：从手指放开的地方弹回原位
        el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 160, easing: "ease-out" });
      }
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: false });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", reset);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", reset);
      reset();
    };
  }, []);
  // 用过去的那一天从对面那一侧滑进来、淡入。layout effect：抢在浏览器画新一天之前把起点摆好，不闪一下
  useLayoutEffect(() => {
    const dir = swipedIn.current;
    swipedIn.current = null;
    const el = swipeRef.current;
    if (!dir || !el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate(
      [
        { transform: `translateX(${dir * 40}%)`, opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" }
    );
  }, [day]);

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
  // 去年同期（跟电脑版浮层同一份，./lastYear.ts）：**展开了才显示，也展开了才去拿**（2026-12-02 用户要的）
  // 小结展开没有：首屏一律收着（服务端不知道 localStorage），挂上以后按这台手机记的来
  const [sumOpen, setSumOpen] = useState(false);
  const { ly, pending } = useLastYearSummary(sumOpen ? day : null, lastYearMatches);
  useEffect(() => {
    try {
      if (localStorage.getItem(SUM_OPEN_KEY) === "1") setSumOpen(true);
    } catch {}
  }, []);

  // 「当天开始」开关（2026-12-04 用户要的）：开了列表只剩这天开始的单，方便对「今天要交哪几个资源」。
  // 只收窄下面的列表；「几单没配齐」和小结照旧按这一天所有在滑的单算 —— 那是这天的全貌，不跟着开关变。
  // 首屏一律关着（服务端不知道 localStorage），挂上以后按这台手机记的来，跟小结展开同一个做法
  const [startOnly, setStartOnly] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(START_ONLY_KEY) === "1") setStartOnly(true);
    } catch {}
  }, []);
  const toggleStartOnly = useCallback((next: boolean) => {
    setStartOnly(next);
    try {
      localStorage.setItem(START_ONLY_KEY, next ? "1" : "0");
    } catch {}
  }, []);
  const shownOrders = useMemo(() => (startOnly ? startingOn(dayOrders, day) : dayOrders), [startOnly, dayOrders, day]);

  // 点开的那一单（底部详情面板）
  const [openId, setOpenId] = useState<string | null>(null);
  // 长按看历史的那一单（MobileCustomerHistorySheet）。单子被筛掉 / 删了就是 undefined，弹窗跟着没了
  const [historyId, setHistoryId] = useState<string | null>(null);
  const historyOrder: any = historyId ? (model.withDays as any[]).find((x) => x.id === historyId && x.customer_id) : undefined;
  const closeSheet = useCallback(() => setOpenId(null), []);
  const [creating, setCreating] = useState(false);
  // 长按出来的历史面板也算（2026-12-08：漏了它，面板开着手指一横挪，底下的列表跟着平移、松手还换了天）
  sheetOpenRef.current = !!openId || creating || !!historyOrder;

  const label = shortLabel(day);
  const dayNote = noteByDay.get(day);

  return (
    <div data-mobile-overview style={{ marginTop: 10 }}>
      {/* 筛选收起时这一层是空的，不能自己带外边距（不然标题和日期条之间白空一截）：间距挂在 .ov-filters 上（lib/adminMobile.ts） */}
      <div>{filters}</div>

      {/* 必须走 dangerouslySetInnerHTML（CLAUDE.md） */}
      <style
        dangerouslySetInnerHTML={{
          __html:
            // 小结那个 <details> 不要浏览器自带的小三角（右边自己画了一个圆底箭头）
            ".m-sum-head::-webkit-details-marker{display:none}" +
            // 持有人踪迹那一行横着滑，不要滚动条（iOS Safari 认这个，不认 scrollbar-width）
            ".m-trace::-webkit-scrollbar{display:none}",
        }}
      />
      <div
        ref={stripRef}
        className="m-day-strip"
        // 不黏顶（2026-12-05）：手机上 .admin-main 是横向滚动容器，sticky 本来就黏不住，还把下面那行挤得叠上几像素。
        // 跟下面「日期 + 开关」那行之间不画线，靠留白分组（12px），整块更干净
        style={{
          display: "flex",
          gap: 6,
          overflowX: "auto",
          padding: "2px 2px 4px",
          margin: "0 -2px",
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
                // 2026-12-05 用户嫌大、要更圆：54 宽 / 圆角 10 → 48 宽 / 圆角 14，字跟着小一号
                width: 48,
                padding: "5px 0",
                borderRadius: 14,
                border: selected ? "1px solid var(--day-pick)" : "1px solid var(--border)",
                background: selected ? "var(--day-pick)" : peak ? "var(--peak-bg)" : "var(--surface-2)",
                color: selected ? "var(--on-day-pick)" : peak ? "var(--peak)" : isWeekend(d) ? "var(--warn)" : "var(--text)",
                textAlign: "center",
                position: "relative",
                // 今天那格的外圈用周末字那个橙色、加粗到 3px（--warn，2026-12-02 用户要的：要一眼跳出来），原来是 2px 黑的
                outline: d === today && !selected ? "3px solid var(--warn)" : undefined,
                outlineOffset: -3, // 跟粗细一样：整圈画在格子里面，不被横滑那条的边裁掉
              }}
            >
              <div style={{ fontSize: 10.5, opacity: 0.85 }}>{weekday}</div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{date}</div>
              <div style={{ fontSize: 10.5, opacity: 0.85, minHeight: 13 }}>{info ? `${info.count}单` : ""}</div>
            </button>
          );
        })}
      </div>

      {/* 日期条下面这一块左右滑切日期（上面 swipeRef 那段）。只包一层，不加样式 */}
      {/* 外面那层 overflow-x: clip：拖着的时候内容挪出屏外，不让整页跟着多出一截能横滑（clip 不是 hidden，不破坏日期条的 sticky） */}
      <div ref={swipeZoneRef} data-m-swipe-zone style={{ overflowX: "clip", overflowClipMargin: 6 } as React.CSSProperties}>
      <div ref={swipeRef} data-m-swipe>
      {/* 当天小结 */}
      <div style={{ padding: "12px 2px 10px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontSize: 17, fontWeight: 600 }}>
          {label.date} {label.weekday}
          {day === today ? " · 今天" : ""}
        </span>
        {openCount > 0 && (
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: "var(--await-text)",
              background: "var(--await-bg)",
              borderRadius: 999,
              padding: "2px 9px",
            }}
          >
            {openCount} 单没配齐
          </span>
        )}
        {/* 开关挪到这一行最右边、字在开关左边，文字照旧「当天开始」（2026-12-05 用户要的） */}
        <span style={{ marginLeft: "auto" }}>
          <Switch
            checked={startOnly}
            onChange={toggleStartOnly}
            label="当天开始"
            labelFirst
            title="开了只显示这天开始的单"
          />
        </span>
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
          margin: "0 0 12px",
          // 2026-12-05 用户要「更好看」：圆角放大、里面留白多一点、轻轻一层阴影（位置和内容不动）
          borderRadius: 14,
          border: "1px solid var(--border)",
          background: "var(--surface-2)",
          boxShadow: "0 1px 3px rgba(0,0,0,.05)",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <summary
          className="m-sum-head"
          style={{
            listStyle: "none",
            cursor: "pointer",
            padding: "11px 12px",
            // 一张 grid 两行：今年这天 / 去年同期这天（展开了才有）。单数、「·」、金额、几男几女各占一列，
            // 两行上下对得齐，「·」和「$」也对着（2026-12-02 用户要的）。差多少在后面，展开 / 收起的箭头在最右。
            // 列之间的空隙写在格子自己的 padding 上（单数和金额贴着「·」，金额和男女之间空一截）
            display: "grid",
            gridTemplateColumns: "max-content max-content max-content max-content minmax(0, 1fr) max-content",
            rowGap: 3,
            alignItems: "baseline",
            fontSize: 14,
          }}
        >
          {/* 不写「这天」：上面标题就是这一天的日期 */}
          <span style={HEAD_COUNT}>
            <b>{sum.day.count}</b> 单
          </span>
          <span style={HEAD_DOT}>·</span>
          <span style={HEAD_AMOUNT}>
            <b style={{ fontSize: 17 }}>${plainNum(sum.day.amount)}</b>
          </span>
          <span style={HEAD_PEOPLE}>
            男 <b>{sum.male}</b> 女 <b>{sum.female}</b>
          </span>
          <span />
          {/* 只放一个图标、不写字（2026-12-05 用户要的）：圆底 + 箭头，收着朝下、展开转 180° 朝上 */}
          <span
            data-m-sum-toggle
            aria-label={sumOpen ? "收起" : "展开"}
            style={{
              justifySelf: "end",
              alignSelf: "center",
              boxSizing: "border-box",
              // 上下各吃进 4px：圆比这一行字高，不让它把整个资源片撑高
              margin: "-4px 0 -4px 8px",
              width: 26,
              height: 26,
              borderRadius: 13,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              background: "var(--surface)",
              border: "1px solid var(--border-strong)",
              color: "var(--text)",
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              aria-hidden
              style={{ transform: sumOpen ? "rotate(180deg)" : undefined, transition: "transform .2s" }}
            >
              <path d="M3 5.5 7 9.5 11 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          {/* 去年同期这一天（灰字，不写「去年」两个字，跟电脑版一样）。人数只写去年几男几女，不算差多少（用户说手机上不要） */}
          {sumOpen &&
            (pending || !ly ? (
              <span data-last-year style={{ gridColumn: "1 / -1", fontSize: 12, color: "var(--text-faint)" }}>
                {pending}
              </span>
            ) : (
              <>
                {ly.day.count === 0 && ly.day.amount === 0 ? (
                  <span data-last-year style={{ ...HEAD_LAST, gridColumn: "1 / 4" }}>
                    去年无
                  </span>
                ) : (
                  <>
                    <span data-last-year style={{ ...HEAD_LAST, ...HEAD_COUNT }}>
                      {ly.day.count} 单
                    </span>
                    <span style={{ ...HEAD_LAST, ...HEAD_DOT }}>·</span>
                    <span data-last-year style={{ ...HEAD_LAST, ...HEAD_AMOUNT }}>
                      ${plainNum(ly.day.amount)}
                    </span>
                  </>
                )}
                <span style={{ ...HEAD_LAST, ...HEAD_PEOPLE }}>
                  {ly.male + ly.female > 0 ? `男 ${ly.male} 女 ${ly.female}` : ""}
                </span>
                {/* 差多少可以占到箭头底下那一格，窄屏上少折一次行 */}
                <span style={{ gridColumn: "5 / -1", fontSize: 12 }}>
                  {!(ly.day.count === 0 && ly.day.amount === 0) && (
                    <DeltaText d={change(sum.day.amount, ly.day.amount)} unit="$" first chip />
                  )}
                </span>
              </>
            ))}
        </summary>
        <div style={{ padding: "2px 12px 12px" }}>
          {/* 三个框按内容自适应宽度（flex 1 1 auto）：数长的那格宽一点（2026-12-05 用户说大小不一样没关系，好看、别超出就行）。
              原来是 grid minmax(max-content, 1fr)，本季数一长三格加起来比屏宽，最右那格被挤出去。
              实在放不下时格子里「N单」折到下一行（AmountCount 的 flexWrap），格子本身不会伸出物品片 */}
          <div style={{ display: "flex", gap: 6 }}>
            <SumTile label="本周" t={sum.weekToDate} prev={ly?.weekToDate} pending={pending} />
            <SumTile label="本月" t={sum.monthToDate} prev={ly?.monthToDate} pending={pending} />
            <SumTile label="本季" t={sum.seasonToDate} prev={ly?.seasonToDate} pending={pending} />
          </div>
        </div>
      </details>
      {dayNote && (
        <div style={{ fontSize: 13, color: "var(--text-muted)", padding: "0 2px 6px" }}>📌 {dayNote}</div>
      )}

      {/* 当天的单子 */}
      <div style={{ display: "flex", flexDirection: "column", gap: 5, paddingBottom: 90 }}>
        {shownOrders.length === 0 && (
          <p style={{ color: "var(--text-muted)", fontSize: 14, padding: "24px 0", textAlign: "center" }}>
            {dayOrders.length > 0 ? "这天没有开始的单子" : "这天没有单子"}
          </p>
        )}
        {shownOrders.map((o) => (
          <OrderCard
            key={o.id}
            o={o}
            day={day}
            cards={assignedTo.get(o.id) ?? []}
            note={model.instantEditors[o.id]?.note ?? ""}
            admins={admins}
            primaryAdminId={primaryAdminId}
            onOpen={() => setOpenId(o.id)}
            onLongPress={() => setHistoryId(o.id)}
          />
        ))}
      </div>
      </div>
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
          today={today}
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

      {historyOrder && (
        <MobileCustomerHistorySheet
          customerId={historyOrder.customer_id}
          orderId={historyOrder.id}
          name={displayName(historyOrder.customers)}
          current={`${formatDayRanges([...(historyOrder.demand_days as string[])].sort())} ${historyOrder.location ?? ""} · ${formatParty(historyOrder.male_count, historyOrder.female_count)}`}
          onClose={() => setHistoryId(null)}
          onOpenOrder={() => {
            setHistoryId(null);
            setOpenId(historyOrder.id);
          }}
        />
      )}

      {openId && <MobileOrderSheet orderId={openId} model={model} admins={admins} primaryAdminId={primaryAdminId} today={today} itemMode={itemMode} dayPrices={newOrder.dayPrices} deleteAction={deleteAction} onClose={closeSheet} />}
    </div>
  );
}

function OrderCard({
  o,
  day,
  cards,
  note,
  admins,
  primaryAdminId,
  onOpen,
  onLongPress,
}: {
  o: any;
  day: string;
  cards: any[];
  note: string;
  admins: Admin[];
  primaryAdminId: string | null;
  onOpen: () => void;
  /** 长按：看这个客人以前的单子（MobileCustomerHistorySheet）。没挂客人的单不给 */
  onLongPress: () => void;
}) {
  const press = useLongPress(o.customer_id ? onLongPress : null);
  const c = statusColor(o.status);
  // 外框跟电脑版色块同一份算法（lib/orderFrame.ts）：非主要管理员的单是他的颜色、Beta 的单青色
  // （Beta 又是别人的单，里面再叠一圈他的颜色）。手机上不放颜色图例（2026-12-02 用户说的：
  // 占地方，哪个颜色是谁他记得）。左边那道 4px 的粗条还是状态色
  const providerId = effectiveAdminId(o.admin_id, primaryAdminId);
  const frame = orderFrame({
    statusBorder: c.border,
    adminColor: frameColor(o.location, providerId, admins, primaryAdminId),
    innerColor: frameInnerColor(o.location, providerId, admins, primaryAdminId),
    assigning: false,
  });
  const need = computeNeed(o, cards);
  const days = [...(o.demand_days as string[])].sort();
  const nth = days.indexOf(day) + 1;
  const badLocation = isUnknownLocation(o.location);
  const inactive = ["cancelled", "unconfirmed"].includes(o.status);
  return (
    <button
      type="button"
      data-m-order={o.id}
      onClick={() => {
        // 长按刚弹出历史，松手时浏览器还会补一个 click —— 吞掉，不然历史底下又叠一个详情
        if (press.consumeClick()) return;
        onOpen();
      }}
      {...press.handlers}
      // 两行，一屏多看几单（2026-12-01 用户要的）：
      //   名字 地点 ……………… 状态 $金额
      //   分配进度 · 日期（第几天） · 已配的资源 · 备注   ← 一行放不下就省略号
      // 进度里已经带着人数（男0/2），配齐了写「✓ 1男1女」，人数不单独占地方
      style={{
        textAlign: "left",
        width: "100%",
        padding: "7px 10px",
        borderRadius: 8,
        border: frame.border,
        boxShadow: frame.boxShadow,
        borderLeft: `4px solid ${c.border}`,
        background: c.bg,
        color: c.text,
        opacity: inactive ? 0.6 : 1,
        // 长按时别弹系统的「拷贝 / 查询」菜单、别选中文字
        WebkitTouchCallout: "none",
        WebkitUserSelect: "none",
        userSelect: "none",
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

function SumTile({ label, t, prev, pending }: { label: string; t: Tally; prev?: Tally; pending: string | null }) {
  const none = prev && prev.count === 0 && prev.amount === 0;
  return (
    <div style={{ flex: "1 1 auto", padding: "8px 8px", borderRadius: 11, background: "var(--surface)", border: "1px solid var(--border)" }}>
      <div style={{ fontSize: 11, fontWeight: 500, color: "var(--text-muted)", marginBottom: 2 }}>{label}</div>
      {/* 金额在左、单数在右，今年和去年同期（灰字）两行的单数右对齐、上下对得齐（2026-12-02 用户要的）。
          不折行：放不下由外面那张 grid 把这一格撑宽（minmax(max-content, 1fr)） */}
      <AmountCount style={{ fontSize: 16, fontWeight: 700 }} amount={t.amount} count={t.count} countColor="var(--text-muted)" countSize={12} />
      {pending || !prev || none ? (
        <div data-last-year style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 3 }}>
          {pending || !prev ? pending : "去年无"}
        </div>
      ) : (
        <div data-last-year style={{ marginTop: 3 }}>
          <AmountCount style={{ fontSize: 11, color: "var(--text-faint)" }} amount={prev.amount} count={prev.count} />
        </div>
      )}
      {!pending && prev && !none && (
        <div style={{ fontSize: 11, marginTop: 5 }}>
          <DeltaText d={change(t.amount, prev.amount)} unit="$" first chip />
        </div>
      )}
    </div>
  );
}

/** 小结格子里的一行：$金额 靠左、N 单 靠右（右边对齐，两行字号不同也对得齐） */
function AmountCount({
  amount,
  count,
  style,
  countColor,
  countSize,
}: {
  amount: number;
  count: number;
  style: React.CSSProperties;
  countColor?: string;
  countSize?: number;
}) {
  return (
    <div style={{ ...style, display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 6, whiteSpace: "nowrap" }}>
      <span>${plainNum(amount)}</span>
      <span style={{ marginLeft: "auto", fontSize: countSize, fontWeight: 400, ...(countColor ? { color: countColor } : {}) }}>
        {/* 跟日期条上一样写「12单」不带空格：一格才百来像素，省下的几像素让本季那格也放得下 */}
        {count}单
      </span>
    </div>
  );
}

/** 差多少：涨绿跌红（./lastYear.ts 的 deltaView，跟电脑版同一份） */
function DeltaText({ d, unit, first, chip }: { d: ReturnType<typeof change>; unit: "$" | "人"; first?: boolean; chip?: boolean }) {
  const v = deltaView(d, unit, true);
  // chip：带底色的小胶囊（涨绿底、跌红底），手机小结里用
  const chipStyle: React.CSSProperties | undefined =
    chip && v.dir !== "flat"
      ? {
          display: "inline-block",
          background: v.dir === "up" ? "var(--delta-up-bg)" : "var(--delta-down-bg)",
          borderRadius: 6,
          padding: "1px 6px",
        }
      : undefined;
  return (
    // 金额和百分比各自不断开，放不下时百分比整个折到下一行，不会撑出格子
    <span data-delta={v.dir} style={{ color: v.color, fontWeight: 600, marginLeft: first ? 0 : 6, ...chipStyle }}>
      <span style={{ whiteSpace: "nowrap" }}>{v.amount}</span>
      {v.pct ? " " : ""}
      {v.pct && <span style={{ whiteSpace: "nowrap" }}>{v.pct}</span>}
    </span>
  );
}

// 长按多久算长按。iOS 自带的长按是 ~500ms，短一点手感更跟手，但太短滑动列表时一停就误触
const LONG_PRESS_MS = 450;
// 手指挪了超过这么多就是在滑（上下滚列表、左右切日子），不算长按
const LONG_PRESS_SLOP = 8;

/**
 * 单子卡片的长按。用 pointer 事件（手指和鼠标一套），按住 LONG_PRESS_MS 不挪就触发，
 * 挪开 / 抬起 / 被系统取消（开始滚动）就作废。触发时震一下（安卓有，iOS Safari 没有 vibrate，静默跳过）。
 * 定时器是命令式的，撤销点：抬起、挪开、取消、卸载都清
 */
function useLongPress(onLongPress: (() => void) | null) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cb = useRef(onLongPress);
  cb.current = onLongPress;
  // 按住期间整页不许选字（suppressSelection.ts）：抬起 / 挪开 / 取消 / 卸载时撤
  const release = useRef<(() => void) | null>(null);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
    release.current?.();
    release.current = null;
  };
  useEffect(() => clear, []);
  return {
    /** 这次 click 是长按之后补的那个：吞掉 */
    consumeClick() {
      if (!fired.current) return false;
      fired.current = false;
      return true;
    },
    handlers: {
      onPointerDown(e: React.PointerEvent) {
        fired.current = false;
        if (!cb.current || (e.pointerType === "mouse" && e.button !== 0)) return;
        clear();
        start.current = { x: e.clientX, y: e.clientY };
        release.current = suppressSelection();
        timer.current = setTimeout(() => {
          timer.current = null;
          start.current = null;
          fired.current = true;
          try {
            navigator.vibrate?.(10);
          } catch {}
          cb.current?.();
        }, LONG_PRESS_MS);
      },
      onPointerMove(e: React.PointerEvent) {
        const s = start.current;
        if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > LONG_PRESS_SLOP) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear,
      // 安卓长按会弹系统菜单（右键菜单）：有长按的资源片上不要它
      onContextMenu(e: React.MouseEvent) {
        if (cb.current) e.preventDefault();
      },
    },
  };
}
