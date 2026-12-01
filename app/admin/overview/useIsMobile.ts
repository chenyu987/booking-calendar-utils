"use client";

import { useEffect, useState } from "react";
import { MOBILE_BREAKPOINT, looksLikePhone } from "@/lib/adminMobile";

// 排期总览手机版 / 桌面版二选一（MobileOverview vs 日历）。
//
// 两套都画、用 CSS 藏一套不行：日历一季一千八百单，手机上白画一遍就是几秒。
// 所以只画一套：首屏按服务端从 User-Agent 猜的（initial），挂上以后再看一遍 ——
// 首屏两边一致，不会 hydration 不匹配。
//
// 判断规则：**是手机就一直是手机版，不管横竖**；不是手机（电脑、平板）才看屏宽，
// 窗口拖到 768 以下也切过来。光看屏宽的话，手机一横过来（iPhone Pro Max 横屏约 930px）
// 就跳成桌面日历、竖回来又跳回去（2026-12-01 用户定的：横竖都用手机版）。
export function useIsMobile(initial: boolean): boolean {
  const [mobile, setMobile] = useState(initial);
  useEffect(() => {
    // 服务端认的那次可能没带上 User-Agent（代理、预取），浏览器这边自己再认一遍
    const phone = looksLikePhone(navigator.userAgent);
    const mq = window.matchMedia(`(max-width:${MOBILE_BREAKPOINT}px)`);
    const sync = () => setMobile(phone || mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return mobile;
}
