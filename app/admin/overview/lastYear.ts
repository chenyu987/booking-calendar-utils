"use client";

import { useEffect, useMemo, useState } from "react";
import { lastYearSummary, type Change, type DayOrder, type DaySummary } from "@/lib/daySummary";
import { seasonOf } from "@/lib/season";

// 排期总览「去年同期」那几行的数据：电脑版的日子浮层（DayHoverCard）和手机版的当天小结（MobileOverview）共用。
//
// 去年同期那天往回推 364 天、按周几对齐，周 / 月 / 季截至那天，规则和理由在 lib/daySummary.ts。
// 去年的单不在页面手上（一次只读一季）：要用的时候才去 last-year 路由拿那一季要的那一段，
// 按季记在 lastYearCache 里（模块级，两个地方共用一份），换页才丢。
// 拿回来的是没筛过的，跟今年的单过同一个筛选（matches = overviewModel 的 orderMatchesFilter）。

export type LastYearOrder = DayOrder & { location?: string | null; admin_id?: string | null };

/** 季 key → 那一季日子的去年同期要用的单 */
const lastYearCache = new Map<string, Promise<LastYearOrder[] | "error">>();

function loadLastYear(seasonKey: string): Promise<LastYearOrder[] | "error"> {
  let p = lastYearCache.get(seasonKey);
  if (!p) {
    p = fetch(`/admin/overview/last-year?season=${encodeURIComponent(seasonKey)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: { orders: LastYearOrder[] }) => j.orders)
      .catch(() => {
        lastYearCache.delete(seasonKey); // 下次要用时再试一次
        return "error" as const;
      });
    lastYearCache.set(seasonKey, p);
  }
  return p;
}

/**
 * 这一天的去年同期小结。day 传 null = 现在不要（浮层没出来 / 手机上小结收着）—— 不去拿。
 * pending：还没回来 / 没拿到时每行该写的那句；有了数就是 null
 */
export function useLastYearSummary(
  day: string | null,
  matches: (o: LastYearOrder) => boolean
): { ly: DaySummary | null; pending: string | null } {
  const [lastYear, setLastYear] = useState<{ key: string; orders: LastYearOrder[] | "error" } | null>(null);
  const seasonKey = day ? seasonOf(day).key : null;
  useEffect(() => {
    if (!seasonKey) return;
    let live = true;
    loadLastYear(seasonKey).then((orders) => {
      if (live) setLastYear((cur) => (cur?.key === seasonKey && cur.orders === orders ? cur : { key: seasonKey, orders }));
    });
    return () => {
      live = false;
    };
    // day 也算进来：没拿到（error）的那季，换一天再要时重试
  }, [seasonKey, day]);
  const orders = lastYear && lastYear.key === seasonKey ? lastYear.orders : null;
  const filtered = useMemo(() => (Array.isArray(orders) ? orders.filter(matches) : orders), [orders, matches]);
  const ly = useMemo(
    () => (day && Array.isArray(filtered) ? lastYearSummary(filtered, day) : null),
    [day, filtered]
  );
  return { ly, pending: filtered === "error" ? "去年的数据没拿到" : !ly ? "去年同期…" : null };
}

const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "±");

/** 差值怎么写、什么颜色：涨绿跌红（--ok / --danger），持平灰。去年是 0 没有百分比（pct 空串） */
/** 不带千位逗号的数（手机小结用：格子窄，2026-12-05 用户说不要逗号也读得懂），小数最多两位 */
export const plainNum = (n: number) => n.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 2 });

/** plain：不带千位逗号（手机） */
export function deltaView(d: Change, unit: "$" | "人", plain = false) {
  const abs = plain ? plainNum(Math.abs(d.delta)) : Math.abs(d.delta).toLocaleString();
  const dir = d.delta > 0 ? "up" : d.delta < 0 ? "down" : "flat";
  return {
    dir,
    amount: unit === "$" ? `${sign(d.delta)}$${abs}` : `${sign(d.delta)}${abs} 人`,
    pct: d.pct === null ? "" : `${sign(d.pct)}${Math.abs(d.pct)}%`,
    color: dir === "up" ? "var(--ok)" : dir === "down" ? "var(--danger)" : "var(--text-faint)",
  };
}

