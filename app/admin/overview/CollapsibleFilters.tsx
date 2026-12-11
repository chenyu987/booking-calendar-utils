"use client";

import { useState } from "react";
import { ICON_BTN } from "./CollapsibleResourcePanel";

// 资源栏的工具条 + 可收起的筛选（2026-12-11 重新排过，用户嫌原来乱）。
//
//   资源  1 / 220 张 · 清除                       ← 标题行（ResourcePanel 画）：筛过了就写「几 / 总共」，旁边就是清除
//   [ 🔍 搜物主姓名…………… ] [筛选] [排序]      ← 搜索常驻：最常用的就是它，原来得先点「筛选」才出来
//   alpha · 男资源                                 ← 收起着、又有下拉在生效时才有这一行
//   [全部资源 ▾] [男女不限 ▾]                     ← 展开才有：胶囊下拉，跟顶上那排一个样子
//   [上次去哪 ▾] [哪个地点 ▾]
//   [出租中 ▾]
//
// 设计上最关键的一点照旧：收起之后**不能把「当前正在筛选」这件事一起藏掉**，
// 不然筛掉一半资源之后收起来，过一会儿回来看只会觉得「我的资源怎么少了」。
//
// 收起时下拉**藏起来（display:none）而不是卸掉**：搜索框跟它们在同一个表单里，
// 卸掉的话打一个字提交上去就把类型 / 男女那几个条件冲掉了。
// 默认收起 —— 平时都是直接看资源列表，筛选是偶尔为之。
export default function CollapsibleFilters({
  initialCollapsed,
  hasFilter,
  activeCount,
  summary,
  search,
  sortSlot,
  children,
}: {
  initialCollapsed: boolean;
  hasFilter: boolean;
  /** 有几个条件在生效（不算搜索），标在筛选图标右上角 */
  activeCount: number;
  /** 哪几个下拉在生效（「alpha · 男资源」），空 = 一个都没有 */
  summary: string;
  /** 常驻的搜索框 */
  search: React.ReactNode;
  /** 排序入口，紧跟在筛选图标后面。它俩是一对：一个管「看哪些」、一个管「怎么排」 */
  sortSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `resource_filters_collapsed=${next ? "1" : "0"}; path=/; max-age=31536000`;
  }

  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 2, minWidth: 0 }}>
        <div style={{ flex: 1, minWidth: 0, marginRight: 4 }}>{search}</div>
        <button
          type="button"
          onClick={toggle}
          title={collapsed ? "展开筛选" : "收起筛选"}
          aria-label={collapsed ? "展开筛选" : "收起筛选"}
          aria-expanded={!collapsed}
          className="panel-icon-btn"
          style={{
            ...ICON_BTN,
            position: "relative",
            // 展开着 / 有条件生效：图标亮起来，一眼知道「筛选这事正在起作用」
            color: hasFilter ? "var(--warn)" : collapsed ? "var(--text-muted)" : "var(--text)",
            background: collapsed ? "transparent" : "var(--surface-2)",
          }}
        >
          {/* 漏斗 */}
          <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
            <path
              d="M2.5 3h11l-4.2 5.2v4.3l-2.6 1.2V8.2z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          {activeCount > 0 && (
            <span
              aria-hidden
              style={{
                position: "absolute",
                top: 2,
                right: 1,
                minWidth: 13,
                height: 13,
                padding: "0 3px",
                boxSizing: "border-box",
                borderRadius: 7,
                background: "var(--warn)",
                color: "var(--on-solid)",
                fontSize: 9,
                fontWeight: 700,
                lineHeight: "13px",
                textAlign: "center",
              }}
            >
              {activeCount}
            </span>
          )}
        </button>
        {sortSlot}
      </div>

      {/* 展开着的时候下拉本身就把条件写在脸上了（生效的那几个加粗），不用再摘一遍 */}
      {collapsed && summary && (
        <div
          title={summary}
          style={{
            marginTop: 6,
            paddingLeft: 2,
            fontSize: 12,
            color: "var(--warn)",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {summary}
        </div>
      )}

      <div style={{ display: collapsed ? "none" : "block", marginTop: 8 }}>{children}</div>
    </div>
  );
}
