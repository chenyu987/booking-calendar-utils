// 排期总览筛选那一排的下拉，长成圆角胶囊（2026-12-11 用户嫌原生下拉丑）。
// 还是原生 <select>（appearance:none 去掉系统那套外观，右边自己画一个细箭头）：
// FilterForm 按 name 收值、手机上弹系统选择轮、测试 selectOption，全都照旧。
//
// active = 这一项正在筛（不是「全部…」那档）：边框加深、字加粗，扫一眼就知道哪几项在生效
export default function PillSelect({
  active,
  width,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { active: boolean; width?: number | "100%" }) {
  return (
    // width="100%"：撑满所在那一格（资源栏的筛选是两列网格）
    <span style={{ position: "relative", display: "inline-flex", alignItems: "center", flexShrink: 0, width: width === "100%" ? "100%" : undefined, minWidth: 0 }}>
      <select
        {...props}
        style={{
          appearance: "none",
          WebkitAppearance: "none",
          width,
          height: 28,
          boxSizing: "border-box",
          padding: "0 24px 0 12px",
          borderRadius: 14,
          border: `1px solid ${active ? "var(--text-muted)" : "var(--border)"}`,
          background: active ? "var(--surface)" : "var(--surface-2)",
          color: active ? "var(--text)" : "var(--text-muted)",
          fontSize: 12,
          fontWeight: active ? 600 : 400,
          lineHeight: "26px",
          cursor: "pointer",
          // 选项比框长的时候（地点的全称）截断，别把框顶开
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          overflow: "hidden",
        }}
      >
        {children}
      </select>
      <svg
        aria-hidden
        width="10"
        height="10"
        viewBox="0 0 10 10"
        style={{ position: "absolute", right: 10, pointerEvents: "none", color: "var(--text-faint)" }}
      >
        <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
