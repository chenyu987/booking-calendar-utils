"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Admin } from "@/lib/admins";
import { OVERVIEW_FILTERS_COOKIE, parseOverviewQuery } from "@/lib/overviewQuery";
import type { ItemMode } from "@/lib/itemMode";

// 排期总览标题旁边的「筛选」开关：把统计数字（流水那几个）、顶上那排下拉（季 / 区域 / 地点 / 状态 /
// 管理员 / 类型）和状态图例一起收起来。缩放在开关旁边，不跟着收。手机上那两段要占大半屏，日历被挤到底下去（2026-11-26 用户要的）。
//
// 收起是**注入一条 CSS 规则**（`.ov-foldable{display:none}`），不是让那几段自己订阅状态：
// 它们散在服务端组件和 OverviewBoard 里，规则跟节点死活无关，重渲染出来的新节点自动带上，不用清理。
//
// 跟资源那边的 CollapsibleFilters 同一条：收起之后**不能把「正在筛选」一起藏掉**，
// 不然过一会儿回来只会觉得单子怎么少了。所以有条件生效时按钮标成警示色、写上几项。
export default function FiltersToggle({
  initialCollapsed,
  admins,
  itemMode,
}: {
  initialCollapsed: boolean;
  admins: Admin[];
  itemMode: ItemMode;
}) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const sp = useSearchParams();
  const { orderFilter } = parseOverviewQuery(sp, admins);
  // 不是本季、区域 / 地点 / 状态 / 管理员、类型开关 —— 收起来就看不见的那几样
  const active = [sp.get("season"), orderFilter.region, orderFilter.mtn, orderFilter.status, orderFilter.admin, itemMode].filter(
    Boolean
  ).length;

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${OVERVIEW_FILTERS_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000`;
  }

  return (
    <>
      {collapsed && <style dangerouslySetInnerHTML={{ __html: ".ov-foldable{display:none!important}" }} />}
      <button
        type="button"
        onClick={toggle}
        aria-expanded={!collapsed}
        title={collapsed ? "展开统计、筛选和图例" : "收起统计、筛选和图例"}
        style={{
          fontSize: 13,
          lineHeight: 1,
          padding: "5px 9px",
          cursor: "pointer",
          border: "1px solid var(--border)",
          borderRadius: 4,
          background: collapsed && active ? "var(--danger-soft-bg)" : "var(--surface-2)",
          color: collapsed && active ? "var(--warn)" : "var(--text-muted)",
          whiteSpace: "nowrap",
        }}
      >
        {collapsed ? "▾" : "▴"} 筛选{collapsed && active > 0 ? ` · ${active} 项生效` : ""}
      </button>
    </>
  );
}
