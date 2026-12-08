"use client";

// 手机排期总览长按看客人历史时，整页不许选字（2026-12-08 两轮实机截图）。
//
// 只给卡片、面板各自设 user-select:none 不够：手指按住时 iOS 自己的长按（~500ms）在跑，
// 我们 450ms 弹出面板之后它接着走完，落点要么是面板里的字（选中「Zach」），要么是遮罩 / 底下那页
// （整页全选、弹「Copy / Look Up」，选区拖动时还会把 fixed 的那层带歪）。
// 所以从按下那一刻起到面板关掉，整页都不让选字、不弹系统菜单；漏网的选区（selectionchange）当场清掉。
//
// 命令式改 DOM：注入一条全局 <style> + 两个 document 监听。按引用计数挂 / 撤 ——
// 长按（按下到抬起）和面板（挂上到卸载）各拿一份，最后一个放手时整个撤掉（CLAUDE.md「命令式改了 DOM 就得自己负责撤」）。
// 输入框照常能选字、能打字。

const STYLE_ID = "m-no-select";
const CSS =
  "html,body,body *:not(input):not(textarea):not([contenteditable]){" +
  "-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}";

let holders = 0;

function editing(): boolean {
  const a = document.activeElement;
  return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || (a as HTMLElement).isContentEditable);
}

function clearSelection() {
  if (editing()) return; // 输入框里选字是正常操作，别抢
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && !sel.isCollapsed) sel.removeAllRanges();
}

function onContextMenu(e: Event) {
  e.preventDefault();
}

/** 开始禁选字，返回撤销函数（只生效一次，重复调不会多减） */
export function suppressSelection(): () => void {
  if (typeof document === "undefined") return () => {};
  if (holders++ === 0) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
    document.addEventListener("selectionchange", clearSelection);
    document.addEventListener("contextmenu", onContextMenu, true);
  }
  clearSelection();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--holders > 0) return;
    document.getElementById(STYLE_ID)?.remove();
    document.removeEventListener("selectionchange", clearSelection);
    document.removeEventListener("contextmenu", onContextMenu, true);
  };
}
