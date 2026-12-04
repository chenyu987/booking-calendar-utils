// Epbeta 的 logo：两张叠着的物品（一张出租、一张接手 = 匹配），前面那张上是地点。
// 亮色、暗色是两套配色（亮 = 没底板的蓝资源，暗 = 深蓝底板 + 白资源），全走 lib/theme.ts 的 brand-* token。
// 浏览器标签图标 app/icon.svg 是同一张图形，那边是独立文件读不到 CSS 变量，颜色另写了一份 —— 改图形记得两边一起改。

export function EpbetaMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden="true" style={{ display: "block", flex: "none" }}>
      <rect width="96" height="96" rx="22" fill="var(--brand-tile)" />
      {/* 没底板：资源放大撑满整个方块 */}
      <g style={{ display: "var(--brand-flat)" }}>
        <rect x="30" y="8" width="60" height="46" rx="8" fill="var(--brand-card-back)" />
        <rect x="6" y="28" width="68" height="56" rx="8" fill="var(--brand-card)" />
        <rect x="13" y="35" width="12" height="9" rx="2" fill="var(--brand-chip)" />
        <path d="M12 78 L32 50 L44 63 L53 54 L68 78 Z" fill="var(--brand-snow)" />
        <path d="M32 50 L26 59 L31 57 L33 61 L37 57 Z" fill="var(--brand-peak)" />
      </g>
      {/* 带底板：用最早 B1/B3 的尺寸（用户 2026-12-04 说这个占比更好），跟 app/icon.svg 一样 */}
      <g style={{ display: "var(--brand-tiled)" }}>
        <rect x="26" y="18" width="56" height="40" rx="6" fill="var(--brand-card-back)" />
        <rect x="14" y="30" width="60" height="44" rx="6" fill="var(--brand-card)" />
        <rect x="20" y="36" width="10" height="7" rx="2" fill="var(--brand-chip)" />
        <path d="M20 68 L36 48 L46 58 L54 50 L68 68 Z" fill="var(--brand-snow)" />
        <path d="M36 48 L31 54 L35 53 L37 56 L40 53 Z" fill="var(--brand-peak)" />
      </g>
    </svg>
  );
}

/** 图标 + 「Epbeta」字样。字号跟着外面走，图标按字号定大小 */
export function EpbetaLogo({ fontSize = 14 }: { fontSize?: number }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: Math.round(fontSize * 0.45), fontSize, fontWeight: 500 }}>
      <EpbetaMark size={Math.round(fontSize * 1.5)} />
      <span>
        Ep<span style={{ color: "var(--brand-chip-text)" }}>i</span>
        <span style={{ color: "var(--brand-kon)" }}>kon</span>
      </span>
    </span>
  );
}
