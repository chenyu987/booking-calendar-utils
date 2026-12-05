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
      {/* 一个漏斗图标（2026-12-05 用户要去掉「筛选」两个字）。电脑上图标旁边还带字，手机上只留图标（.ov-filter-text，lib/adminMobile.ts）。
          收起着、又有筛选在生效：图标变警示色、右上角一个小数字，不能把「正在筛」藏掉 */}
      <button
        type="button"
        className="ov-filter-btn"
        onClick={toggle}
        aria-expanded={!collapsed}
        aria-label={collapsed ? "展开统计、筛选和图例" : "收起统计、筛选和图例"}
        title={collapsed ? "展开统计、筛选和图例" : "收起统计、筛选和图例"}
        style={{
          position: "relative",
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          height: 32,
          minWidth: 32,
          boxSizing: "border-box",
          justifyContent: "center",
          fontSize: 13,
          lineHeight: 1,
          padding: "0 9px",
          cursor: "pointer",
          border: `1px solid ${!collapsed ? "var(--border-strong)" : "var(--border)"}`,
          borderRadius: 16,
          background: !collapsed ? "var(--surface)" : collapsed && active ? "var(--danger-soft-bg)" : "var(--surface-2)",
          color: collapsed && active ? "var(--warn)" : !collapsed ? "var(--text)" : "var(--text-muted)",
          whiteSpace: "nowrap",
        }}
      >
        <svg aria-hidden width="15" height="15" viewBox="0 0 16 16">
          <path
            d="M2.5 3.5h11l-4.2 5v4.3l-2.6 1.2V8.5z"
            fill={!collapsed ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
        <span className="ov-filter-text">筛选{collapsed && active > 0 ? ` · ${active} 项生效` : ""}</span>
        {collapsed && active > 0 && (
          <span
            className="ov-filter-badge"
            aria-hidden
            style={{
              display: "none",
              position: "absolute",
              top: -4,
              right: -4,
              minWidth: 16,
              height: 16,
              padding: "0 4px",
              boxSizing: "border-box",
              borderRadius: 8,
              background: "var(--warn)",
              color: "var(--bg)",
              fontSize: 10,
              fontWeight: 700,
              lineHeight: "16px",
              textAlign: "center",
            }}
          >
            {active}
          </span>
        )}
      </button>
    </>
  );
}
