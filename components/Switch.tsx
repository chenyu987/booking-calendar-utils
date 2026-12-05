"use client";

// iOS 那样的开关：圆角胶囊 + 白圆钮，开了变绿、钮滑到右边。
// 用 <button role="switch">，读屏和键盘（Tab 过来按空格 / 回车）都认。
// 文字标签点了也切（整个 label 是按钮的一部分），手机上手指不用对准那个小胶囊。
export default function Switch({
  checked,
  onChange,
  label,
  title,
  labelFirst = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  title?: string;
  /** 字在左、开关在右（iOS 设置里那种排法） */
  labelFirst?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      title={title}
      onClick={() => onChange(!checked)}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: 0,
        border: "none",
        background: "none",
        color: checked ? "var(--text)" : "var(--text-muted)",
        fontSize: 13,
        cursor: "pointer",
        WebkitTapHighlightColor: "transparent",
      }}
    >
      {labelFirst && label}
      <span
        aria-hidden
        style={{
          position: "relative",
          width: 38,
          height: 22,
          borderRadius: 11,
          flexShrink: 0,
          background: checked ? "var(--switch-on)" : "var(--switch-off)",
          transition: "background 0.2s ease",
        }}
      >
        <span
          style={{
            position: "absolute",
            top: 2,
            left: 2,
            width: 18,
            height: 18,
            borderRadius: "50%",
            background: "var(--switch-knob)",
            boxShadow: "0 1px 3px rgba(0, 0, 0, 0.25)",
            transform: checked ? "translateX(16px)" : "translateX(0)",
            transition: "transform 0.2s ease",
          }}
        />
      </span>
      {!labelFirst && label}
    </button>
  );
}
