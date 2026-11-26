// 「这一块一直长到窗口底下」—— 排期总览的日历和资源清单共用这一份（2026-11-26）。
//
// 高度只能现量：上面那一坨（标题、统计、筛选、图例、报错）多高说不准。难的是**什么时候重量**。
// 这件事栽了好几回，每回都是同一个样子：某个东西变了、没人叫它重算，底下白空一截 ——
//   · 只盯 window resize：上面那块变高矮时不发
//   · 只盯 <html>：外层布局写死了视口高，收起筛选时 <html> 一点没变
//   · 清单盯了自己上面的兄弟、日历没盯：标题旁「筛选」一收，日历照旧
// 所以把「上面的东西会怎么变」一次列全，两个地方都调这一个，别再各写各的：
//   1. 窗口 / 可视区域变了（拖窗口、手机地址栏收起展开）
//   2. <html>、<main> 变了（<main> 里这块上面任何东西变高矮，<main> 都跟着变）
//   3. 从自己一路往上到 <main>，每一层前面的兄弟（量的是它们自己，不靠 <main> 转一手）
export function watchFill(el: HTMLElement, fit: () => void): () => void {
  fit();
  const ro = new ResizeObserver(fit);
  ro.observe(document.documentElement);
  const main = el.closest("main");
  if (main) ro.observe(main);
  for (let node: Element | null = el; node && node !== main; node = node.parentElement) {
    for (let sib = node.previousElementSibling; sib; sib = sib.previousElementSibling) ro.observe(sib);
  }
  window.addEventListener("resize", fit);
  window.visualViewport?.addEventListener("resize", fit);
  return () => {
    ro.disconnect();
    window.removeEventListener("resize", fit);
    window.visualViewport?.removeEventListener("resize", fit);
  };
}

/** 底下留的那点：layout 的底部内边距（8）+ 一点余量，别把整页顶出滚动条 */
export const FILL_BOTTOM_GAP = 10;
