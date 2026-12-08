"use client";

import { useEffect } from "react";
import { isImeEnter } from "@/lib/ime";

// 全站一道闸：**中文输入法选字 / 把拼音当英文上屏时按的回车，不算回车。**
//
// 这个坑反复出：建单弹窗一按建了张空单、日期备注一按存了半截拼音、分配浮动条的备注框一按就存了退出
// （2026-12-08 用户：「这个问题好多地方都有」）。原来是哪个输入框被发现了就在哪儿补一句 isComposing ——
// 每个新输入框都得有人记得加，记不住就又出一次。所以挪到根上统一拦，新写的输入框自动不会犯。
//
// 两件事，都挂在 window 的**捕获阶段**（比 React 挂在根容器上的处理器早，也早于任何组件自己的监听）：
//   1. 输入法那一下回车的 keydown：stopImmediatePropagation，页面上谁都收不到 —— onKeyDown 里的
//      「回车 = 保存 / 提交」全不触发。**不 preventDefault**：上屏本身是输入法的事，不能拦
//   2. 紧跟着的表单提交：Safari 上屏时浏览器自带的「输入框里回车 = 提交」照样会来（keydown 拦不住默认行为），
//      记下时间，300ms 内来的 submit 一律 preventDefault + 截断，Server Action 的表单也一样
//
// 怎么认「输入法的回车」见 lib/ime.ts 的 isImeEnter（Chrome 看 isComposing，Safari 看 keyCode 229）。
export default function ImeEnterGuard() {
  useEffect(() => {
    let imeEnterAt = 0;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isImeEnter(e)) return;
      imeEnterAt = Date.now();
      e.stopImmediatePropagation();
    };
    const onSubmit = (e: Event) => {
      if (Date.now() - imeEnterAt > 300) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("submit", onSubmit, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("submit", onSubmit, true);
    };
  }, []);
  return null;
}
