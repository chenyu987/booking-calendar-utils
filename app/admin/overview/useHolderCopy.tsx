"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ErrorToast } from "./AssignActions";

// 复制持有人信息（app/admin/holder-info/route.ts → 持有人 Google Doc 里这个人那一段）。
// 电脑版点资源名（HolderCopyName.tsx）、手机版点「复制」（MobileOrderSheet.tsx）共用这一份。
//
// 剪贴板的规矩：写入必须是在点击那一刻**同步发起**的（iPhone 上的浏览器最严）。所以点下去当场就
// 开始写，交给它一个「稍后才有内容」的 Blob，内容到了再落进去。等太久（文档刚改过要重读五六秒）
// 浏览器可能不认了 —— 那时内容已经在手上，就让人**再点一下**：第二下是新的点击、内容现成，直接写。
// 现成的那份最多留 60 秒，过了就扔，别让账号密码在页面里一直挂着。

// 付款信息（usePaymentCopy.ts）也借这一份剪贴板逻辑：它的内容不是一个请求直接给的，所以 source 也能是个函数
export type CopyReply = { name?: string; text?: string; error?: string; /** 成功后顶上那句，不给就是「已复制 X 的信息」 */ toast?: string };
type Reply = CopyReply;
export type HolderCopyPhase = "idle" | "busy" | "done" | "retry";

const RETRY_TTL = 60_000;

/**
 * @param source 问哪个：`resource=<资源 id>`（一个人）或 `order=<单 id>`（这单所有人）；
 *   或者一个自己去拿内容的函数（付款信息）
 * @param retryHint 写不进剪贴板、要人再点一下时顶上提示里怎么说（「再点一下名字」）；
 *   不给就不弹提示 —— 手机版的按钮自己会变成「再点一下复制」
 */
export function useHolderCopy(source: string | (() => Promise<CopyReply>), fallbackName: string, retryHint?: string) {
  const [phase, setPhase] = useState<HolderCopyPhase>("idle");
  const [ok, setOk] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pending = useRef<{ text: string; name: string; toast?: string } | null>(null);
  const timers = useRef<number[]>([]);

  // 撤销点：卸载时把计时器和手上那份内容都清掉
  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      pending.current = null;
    },
    [],
  );
  const later = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms));

  const succeed = (name: string, toast?: string) => {
    pending.current = null;
    setErr(null);
    setPhase("done");
    setOk(toast ?? `已复制 ${name} 的信息`);
    later(2500, () => {
      setOk(null);
      setPhase((p) => (p === "done" ? "idle" : p));
    });
  };

  const copy = () => {
    if (phase === "busy") return;
    setErr(null);
    setOk(null);

    // 第二下：内容已经在手上，直接写
    const ready = pending.current;
    if (phase === "retry" && ready) {
      navigator.clipboard.writeText(ready.text).then(
        () => succeed(ready.name, ready.toast),
        () => setErr("还是没写进剪贴板，换个浏览器试试"),
      );
      return;
    }

    setPhase("busy");
    const res = (
      typeof source === "string"
        ? fetch(`/admin/holder-info?${source}`, { cache: "no-store" }).then((r) => r.json() as Promise<Reply>)
        : source()
    ).catch((): Reply => ({ error: "连不上服务器" }));
    const blob = res.then((j) => {
      if (!j.text) throw new Error(j.error ?? "没拿到");
      return new Blob([j.text], { type: "text/plain" });
    });
    const copied = (async () => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      } catch {
        // 老一点的浏览器不收 Promise 形式的 ClipboardItem：等内容到了再普通地写一次
        const j = await res;
        if (!j.text) throw new Error(j.error ?? "没拿到");
        await navigator.clipboard.writeText(j.text);
      }
    })();
    Promise.allSettled([res, copied]).then(([r, c]) => {
      const j: Reply = r.status === "fulfilled" ? r.value : {};
      const name = j.name ?? fallbackName;
      if (c.status === "fulfilled") return succeed(name, j.toast);
      if (j.text) {
        // 拿到了、写不进去：多半是等太久，浏览器不认这次点击了
        pending.current = { text: j.text, name, toast: j.toast };
        setPhase("retry");
        if (retryHint) setOk(`拿到了，剪贴板没写进去 —— ${retryHint}复制`);
        later(RETRY_TTL, () => {
          pending.current = null;
          setOk(null);
          setPhase((p) => (p === "retry" ? "idle" : p));
        });
        return;
      }
      setPhase("idle");
      setErr(j.error ?? "复制失败");
    });
  };

  // 提示挂到 body 上：留在色块里的话被色块的层级压在分配浮动条底下，看不见
  const toasts = (
    <>
      {err && createPortal(<ErrorToast message={err} onClose={() => setErr(null)} />, document.body)}
      {ok &&
        createPortal(
          <div
            className="top-pin"
            style={{
              position: "fixed",
              top: 8,
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 60,
              padding: "8px 14px",
              background: "var(--solid-bg)",
              color: "var(--on-solid)",
              borderRadius: 8,
              fontSize: 12,
              lineHeight: 1.4,
              whiteSpace: "nowrap",
            }}
          >
            {ok}
          </div>,
          document.body,
        )}
    </>
  );

  return { phase, copy, toasts };
}

// 复制 / 打勾 / 叉 三个线条图标，手机分配区和电脑浮动条共用
export const ICON_COPY = "M9 9h11v11H9z M5 15H4V4h11v1";
export const ICON_CHECK = "M5 12.5l4.5 4.5L19 7.5";
export const ICON_X = "M6 6l12 12 M18 6L6 18";

export function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
