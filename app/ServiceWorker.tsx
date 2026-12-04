"use client";

import { useEffect } from "react";

// 注册 public/sw.js（为什么要它、它只做什么，见那个文件开头）。
//
// 只在正式构建里注册：dev 下 SW 会把热更新和「明明改了没变」的排查搅得更乱。
// E2E 构建也不注册 —— 浏览器测试量的是页面本身，多一层 SW 只会添时序上的变数。
export default function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (process.env.E2E_FAKE_LOGIN === "1") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // 注册失败（隐私模式、浏览器关了 SW）：页面照常用，只是装不成应用、没有离线页
    });
  }, []);
  return null;
}
