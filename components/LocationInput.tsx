"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { LOCATION_OPTIONS, type ItemType } from "@/lib/locations";

/**
 * 填地点名的输入框，**打字之后才给建议**，候选自己画。
 *
 * 原来用原生 <datalist>：一点进去就把全部选项糊出来（所以没打字时连 list 都不挂），
 * 而且长什么样归浏览器管 —— 2026-12 Chrome 一更新，下拉宽度跟着输入框走，
 * 「Locam（VT） · 东北部 · Beta」被截成「Locam（VT）·」。所以自己画：
 * 宽度按内容、最窄跟输入框一样宽，↑↓ 选、回车填入、Esc 收起，点一个就填进去。
 *
 * **从头匹配，不是包含**：打「pe」只出 locbl，不出 locao ——
 * 中间碰巧含这两个字母的不该冒出来，一冒出来就得费眼睛去分辨。
 *
 * 除了库里的写法，全称和区域也能从头打：打「whis」出 locaj，
 * 打「regionB」出 locag / ns / locai。按**词**判断开头，
 * 所以「Mount Locao」打「suna」出得来，打「ount」出不来。
 * 最多给 8 条，多了还是糊屏。
 *
 * 受控（value + onChange）和非受控（defaultValue）两种都支持 ——
 * 建单弹窗是受控的，其它几处是表单里的非受控输入。选中一条走原生 setter + input 事件，
 * 两种模式都当成「用户打进去的」，onChange 照常触发。
 *
 * 下拉是输入框的兄弟节点（不 portal 到 body）：好几处「点外面就关 / 退出」是按 DOM contains 判断的，
 * portal 出去点候选就成了点外面。定位用 fixed + 量出来的偏差校正（日历外面有 CSS zoom），
 * 不占布局 —— 分配态色块里的输入框几何不能动。
 *
 * `item` 给了就只提示那一边的地点（排期总览的「Alpha / Beta」开关）。只管提示，
 * 打了另一边的地点名照样能打进去 —— 拦不拦是调用方的事。
 */
export default function LocationInput({
  value,
  defaultValue,
  onChange,
  onKeyDown,
  onFocus,
  onBlur,
  className,
  item,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { item?: ItemType | "" }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [inner, setInner] = useState(String(defaultValue ?? ""));
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const current = value !== undefined ? String(value) : inner;

  const typed = current.trim().toLowerCase();
  const all = open && typed ? pickOptions(typed, item || null) : [];
  // 框里已经是唯一那一条了，就别再挂一个跟框里一样的候选
  const options = all.length === 1 && all[0].value === typed ? [] : all;
  const shown = options.length > 0;

  // 贴着输入框底下。fixed 在 zoom / transform 的祖先里坐标会被缩放或换参照，
  // 所以先按目标放，再量实际落点，差多少补多少
  useLayoutEffect(() => {
    if (!shown) return;
    function place() {
      const input = inputRef.current;
      const list = listRef.current;
      if (!input || !list) return;
      const r = input.getBoundingClientRect();
      const scale = input.offsetWidth ? r.width / input.offsetWidth : 1;
      list.style.minWidth = `${input.offsetWidth}px`;
      list.style.left = "0px";
      list.style.top = "0px";
      const o = list.getBoundingClientRect();
      // 默认左边对齐输入框、贴在底下；右边出窗口就往左挪（极端时贴窗口左边），底下放不下就翻到上面
      const margin = 8;
      let left = r.left;
      if (left + o.width > window.innerWidth - margin) left = Math.max(margin, window.innerWidth - margin - o.width);
      let top = r.bottom + 4;
      if (top + o.height > window.innerHeight - margin && r.top - 4 - o.height >= margin) top = r.top - 4 - o.height;
      list.style.left = `${(left - o.left) / scale}px`;
      list.style.top = `${(top - o.top) / scale}px`;
    }
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [shown, options.length]);

  function pick(v: string) {
    const input = inputRef.current;
    if (!input) return;
    // 原生 setter + input 事件：React 认成用户输入，受控的 onChange、非受控的 inner 都跟着走
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, v);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    setOpen(false);
    setActive(-1);
  }

  return (
    <>
      <input
        {...rest}
        ref={inputRef}
        className={["location-input", className].filter(Boolean).join(" ")}
        value={value}
        defaultValue={defaultValue}
        autoComplete="off"
        onChange={(e) => {
          if (value === undefined) setInner(e.target.value);
          setOpen(true);
          setActive(-1);
          onChange?.(e);
        }}
        onFocus={(e) => {
          setOpen(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setOpen(false);
          setActive(-1);
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (shown && !e.nativeEvent.isComposing) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const n = options.length;
              setActive((i) => (e.key === "ArrowDown" ? (i + 1) % n : i <= 0 ? n - 1 : i - 1));
              return;
            }
            // 选中了一条时回车 = 填入，不往外传（不然弹窗 / 分配态把它当成「提交 / 退出」）
            if (e.key === "Enter" && active >= 0) {
              e.preventDefault();
              e.stopPropagation();
              pick(options[active].value);
              return;
            }
            // Esc 先只收起候选，跟原生 datalist 一样
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              e.nativeEvent.stopImmediatePropagation();
              setOpen(false);
              setActive(-1);
              return;
            }
          }
          onKeyDown?.(e);
        }}
      />
      {shown && (
        <div
          ref={listRef}
          role="listbox"
          data-location-hits
          style={{
            position: "fixed",
            zIndex: 10000,
            maxWidth: 420,
            background: "var(--surface)",
            border: "1px solid var(--border-strong)",
            borderRadius: 8,
            boxShadow: "0 6px 20px rgba(0,0,0,.18)",
            padding: "4px 0",
            // 跟着页面字号走，别继承分配态色块里那 12px / 0.7 透明度之外的花样
            fontSize: 13,
            lineHeight: 1.3,
            fontWeight: 400,
            opacity: 1,
            textAlign: "left",
          }}
        >
          {options.map((m, i) => (
            <div
              key={m.value}
              role="option"
              aria-selected={i === active}
              data-location-hit={m.value}
              // 按下就拦住：不然输入框先失焦、候选先收起来，点的那一下落空
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={(e) => {
                e.stopPropagation();
                pick(m.value);
              }}
              style={{
                padding: "5px 10px",
                cursor: "pointer",
                whiteSpace: "nowrap",
                color: "var(--text)",
                background: i === active ? "var(--option-active)" : "transparent",
              }}
            >
              <span style={{ fontWeight: 600 }}>{m.value}</span>
              <span style={{ fontSize: 12, color: "var(--text-muted)", marginLeft: 8 }}>{m.hint}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** 把「Hidden Valley（Missouri） · 中西部」切成词，用来判断是不是从某个词的开头打的 */
function words(hint: string): string[] {
  return hint
    .toLowerCase()
    .split(/[^a-z0-9一-龥]+/)
    .filter(Boolean);
}

function pickOptions(typed: string, item: ItemType | null) {
  const pool = item ? LOCATION_OPTIONS.filter((m) => m.item === item) : LOCATION_OPTIONS;
  // 库里的写法从头对上的排最前 —— 那是我们自己天天打的那个词
  const byValue = pool.filter((m) => m.value.startsWith(typed));
  const seen = new Set(byValue.map((m) => m.value));
  // 其次是全称/区域里某个词从头对上的
  const byHint = pool.filter(
    (m) => !seen.has(m.value) && words(m.hint).some((w) => w.startsWith(typed))
  );
  return [...byValue, ...byHint].slice(0, 8);
}
