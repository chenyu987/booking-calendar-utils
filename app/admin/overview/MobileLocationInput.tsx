"use client";

import { useState } from "react";
import { searchLocations } from "@/lib/locations";

// 手机上的地点名输入框，带自己画的候选。
//
// 原生 <datalist> 在手机浏览器 / 聊天里基本不弹（iOS 最多在键盘上方塞一两个词），等于没有补全。
// 所以候选自己画在框下面：**打了字才给**，点一个就填进去、收起来。筛选在 lib/locations.ts 的
// searchLocations（能单测）。
export default function MobileLocationInput({
  value,
  onChange,
  style,
}: {
  value: string;
  onChange: (v: string) => void;
  style: React.CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const hits = open ? searchLocations(value) : [];
  // 已经是候选里那一个了，就别再挂着一个跟框里一样的候选
  const shown = hits.length === 1 && hits[0].value === value.trim() ? [] : hits;

  return (
    <div style={{ position: "relative" }}>
      <input
        name="location"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        style={style}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      {shown.length > 0 && (
        <div
          data-m-location-hits
          role="listbox"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: "calc(100% + 4px)",
            zIndex: 5,
            background: "var(--surface)",
            border: "1px solid var(--border-strong)",
            borderRadius: 8,
            boxShadow: "0 6px 20px rgba(0,0,0,.18)",
            overflow: "hidden",
          }}
        >
          {shown.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={false}
              data-m-location-hit={o.value}
              // 按下就拦住：不然输入框先失焦、候选先收起来，点的那一下落空
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "9px 10px",
                border: "none",
                borderTop: "1px solid var(--border)",
                background: "none",
                color: "var(--text)",
                fontSize: 16,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {o.value}
              <span style={{ fontSize: 12, color: "var(--text-muted)", marginLeft: 8 }}>{o.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
