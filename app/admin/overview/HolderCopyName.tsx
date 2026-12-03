"use client";

import { useHolderCopy } from "./useHolderCopy";

// 分配态色块里已配的那个资源的名字：点一下 → 把持有人信息文档里这个人那一段复制到剪贴板
// （逻辑在 useHolderCopy.tsx，手机版的「复制」按钮也用它）。只复制，不打开文档。
// 点的是名字，不是右上角那个撤销分配的叉。
//
// 样式一个都不加（只加 cursor）：这段文字跟普通态那一行是对齐的，「进出编辑差 0」。

export default function HolderCopyName({
  resourceId,
  orderId,
  label,
  style,
}: {
  resourceId: string;
  /** Beta 的单不给账号密码，服务端要看这单的地点 */
  orderId: string;
  label: string;
  style?: React.CSSProperties;
}) {
  // 电脑版名字上放不下字，「再点一下」用顶上的提示说
  const { phase, copy, toasts } = useHolderCopy(`resource=${encodeURIComponent(resourceId)}&order=${encodeURIComponent(orderId)}`, label, "再点一下名字");
  return (
    <>
      <span
        role="button"
        title={phase === "retry" ? "内容拿到了，再点一下复制" : "复制这个人在持有人文档里的信息"}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          copy();
        }}
        style={{
          ...style,
          cursor: phase === "busy" ? "progress" : "pointer",
          // 「再点一下」：只加下划线，不动尺寸（进出编辑差 0）
          ...(phase === "retry" ? { textDecoration: "underline dashed" } : null),
        }}
      >
        {label}
      </span>
      {toasts}
    </>
  );
}
