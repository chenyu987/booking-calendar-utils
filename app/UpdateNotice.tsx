"use client";

import { useEffect, useState } from "react";

// 「有新版本 · 刷新」。2026-12-04 用户要的：加到主屏幕 / 桌面的那个其实就是网页，我们部署了新版本，
// 开着的页面还是旧代码，得刷新才换。所以页面隔一阵问一下服务器现在是哪一版（/version），
// 跟自己身上带的版本号（构建时写死的）对不上，底部就冒出这条提醒。
//
// 什么时候问：打开页面时、切回这个标签 / 从手机后台切回来时（visibilitychange）、开着的话每 5 分钟。
// 不自动刷新：手上可能正填着表单、正配着资源，刷新会把这些弄丢，让人自己点。

const MINE = process.env.NEXT_PUBLIC_APP_VERSION;
const EVERY_MS = 5 * 60 * 1000;

export default function UpdateNotice() {
  const [newer, setNewer] = useState(false);
  // 点了 ✕ 的那个版本：这一版不再提，再部署一次才又冒出来
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [latest, setLatest] = useState<string | null>(null);

  useEffect(() => {
    if (!MINE) return;
    let stopped = false;
    async function check() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/version", { cache: "no-store" });
        if (!res.ok) return;
        const { v } = (await res.json()) as { v: string | null };
        if (stopped || !v) return;
        setLatest(v);
        // 只认「服务器上的比我新」：版本号是构建时间，旧的那台还没下线时可能问到更老的，不该提醒
        setNewer(Number(v) > Number(MINE));
      } catch {
        // 断网、服务器正在重启：下次再问
      }
    }
    check();
    const timer = setInterval(check, EVERY_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, []);

  if (!newer || (latest !== null && latest === dismissed)) return null;

  return (
    <div
      role="status"
      style={{
        position: "fixed",
        left: "50%",
        bottom: "calc(16px + env(safe-area-inset-bottom))",
        transform: "translateX(-50%)",
        zIndex: 2000,
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "8px 8px 8px 16px",
        borderRadius: 999,
        background: "var(--solid-bg)",
        color: "var(--on-solid)",
        fontSize: 14,
        boxShadow: "0 4px 16px rgba(0,0,0,.18)",
        whiteSpace: "nowrap",
      }}
    >
      有新版本
      <button
        type="button"
        onClick={() => window.location.reload()}
        style={{
          border: "none",
          borderRadius: 999,
          padding: "4px 12px",
          background: "var(--on-solid)",
          color: "var(--solid-bg)",
          fontSize: 14,
          fontWeight: 500,
          cursor: "pointer",
        }}
      >
        刷新
      </button>
      <button
        type="button"
        aria-label="先不刷新"
        onClick={() => setDismissed(latest)}
        style={{
          border: "none",
          background: "transparent",
          color: "var(--on-solid)",
          opacity: 0.7,
          fontSize: 16,
          lineHeight: 1,
          padding: "0 6px",
          cursor: "pointer",
        }}
      >
        ✕
      </button>
    </div>
  );
}
