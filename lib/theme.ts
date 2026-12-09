// 亮色 / 暗色两套配色。
//
// 这个项目没有 UI 框架，样式全是内联的，颜色本来是几百处写死的十六进制。
// 要能换肤，唯一不改架构的办法就是：把颜色收成一组 CSS 变量，内联样式里写
// `var(--x)`，换肤只换变量的值。所以这个文件是**颜色的唯一出处**，
// 组件里不该再出现新的 #xxxxxx。
//
// 三种状态：
//   · 没选过 → 跟系统走（prefers-color-scheme）
//   · 选了 → data-theme="light" / "dark" 挂在 <html> 上，压过系统
// 选择存 cookie，服务端渲染时就把 data-theme 写进 <html>，
// 所以刷新不会先闪一下亮色再变暗。

export const THEME_COOKIE = "theme";
export type Theme = "light" | "dark";

export function parseTheme(value: string | undefined): Theme | null {
  return value === "light" || value === "dark" ? value : null;
}

/** token → [亮色, 暗色] */
export const TOKENS: Record<string, [string, string]> = {
  // —— 结构 ——
  "bg": ["#ffffff", "#15171c"],
  "surface": ["#ffffff", "#1d2027"],
  "surface-2": ["#fafafa", "#23262e"],
  "border": ["#e5e5e5", "#333844"],
  "border-strong": ["#cccccc", "#454b58"],
  /** 自己画的下拉候选里，↑↓ / 鼠标停着的那一条（components/LocationInput.tsx） */
  "option-active": ["#e8eef6", "#2c3340"],

  // —— 文字 ——
  "text": ["#222222", "#e7e9ee"],
  "text-muted": ["#666666", "#a9aeba"],
  "text-faint": ["#888888", "#7e8492"],
  /** 实心按钮上的字，两边都是浅的 */
  "on-solid": ["#ffffff", "#ffffff"],
  "solid-bg": ["#111111", "#3f4655"],

  // —— 语义色 ——
  "danger": ["#c0392b", "#f2897b"],
  "ok": ["#1f5c33", "#7ed19a"],
  "warn": ["#a8620d", "#e3a961"],
  "link": ["#1c4e78", "#8ab8e6"],
  /** 开关（components/Switch.tsx）：照 iOS 的系统绿 / 关着的浅灰，白圆钮两边都是白的 */
  "switch-on": ["#b8690f", "#e3a961"], // 跟选中那天的橘黄（day-pick）一个色，2026-12-05 用户要「和谐统一」
  "switch-off": ["#e3e3e6", "#3a3d45"],
  "switch-knob": ["#ffffff", "#ffffff"],
  "peak": ["#5b3fa8", "#c0aef2"],
  // 手机小结里「比去年涨 / 跌多少」那个小胶囊的底色（字色还是 ok / danger）
  "delta-up-bg": ["#e6f4e9", "#1a2c20"],
  "delta-down-bg": ["#fbe9e7", "#33211f"],
  /** 手机排期总览日期条上选中的那天：实底橘黄，跟「今天」外圈、周末字同一个色系（2026-12-04 用户要的，原来是 solid-bg 黑 / 灰）。
   *  暗色下橘黄偏浅，白字看不清，字用深色 */
  "day-pick": ["#b8690f", "#e3a961"],
  "on-day-pick": ["#ffffff", "#1d1404"],

  // —— 订单状态（bg / border / text 三件套）——
  // 待处理是**起点**，量最大，而且它本身不代表「有事要办」，所以底色要淡、
  // 要往背景里退，让有颜色的那几个状态去抓眼睛。
  // 但**不能真透明** —— 全透之后色块只剩一圈描边，在白底上糊成一片，
  // 看不出「这儿有一单」。取原来的 #f1f1f1 和纯白之间那一档：
  // 灰还在，只是压到最轻。
  "st-created-bg": ["#f6f6f7", "#20232c"],
  "st-created-border": ["#d0d0d0", "#3d4350"],
  "st-created-text": ["#444444", "#a9aeba"],
  // 已分配：偏暗的玫瑰粉；待取资源：浅蓝（2026-12-04 用户定的，两个对调过 ——
  // 原来已分配是浅蓝、待取资源是奶油金，待取资源跟未确认的橙挨得太近）。
  // 粉压暗一档，不要那种亮粉
  "st-assigned-bg": ["#f3dbe6", "#33202a"],
  "st-assigned-border": ["#cf8fae", "#6e3a54"],
  "st-assigned-text": ["#8a2c58", "#e8a3c4"],
  "st-pickup-bg": ["#e3f0fb", "#1b2b3d"],
  "st-pickup-border": ["#a9cdeb", "#2f4a68"],
  "st-pickup-text": ["#1c4e78", "#8ab8e6"],
  "st-payment-bg": ["#efe7f5", "#282132"],
  "st-payment-border": ["#c9b0dc", "#4a3d5e"],
  "st-payment-text": ["#5a3878", "#c0aef2"],
  "st-complete-bg": ["#e6f4e9", "#1a2c20"],
  "st-complete-border": ["#a8d5b5", "#2f5340"],
  "st-complete-text": ["#1f5c33", "#7ed19a"],
  // 未确认：正橙。夹在待取资源的金（~36°）和需退款的珊瑚红（~11°）中间，
  // 是这一套里最挤的一段色相，所以**底色也得拉开**，不能只靠描边 ——
  // 待取资源的底是奶油白 (#fdf0dc)，这里给到明确的蜜桃橙 (#fce4d0)，
  // 一眼能分出是两块颜色，而不是同一块的深浅。
  "st-unconfirmed-bg": ["#fce4d0", "#35210f"],
  "st-unconfirmed-border": ["#f4a765", "#6d451d"],
  "st-unconfirmed-text": ["#8f4200", "#f5a558"],
  // 已取消跟待处理都是灰的，原来两档挨得太近（#eeeeee vs #f6f6f7，描边
  // #cccccc vs #d0d0d0），并排看几乎分不出。这里把已取消整体压深一档：
  // 待处理是「几乎看不见的一层灰」，已取消是「实实在在盖了一层灰」，
  // 像盖了个戳。暗色那边同理，往亮里推（暗底上「更灰」= 更亮的中性灰）。
  "st-cancelled-bg": ["#e2e2e5", "#2c2f38"],
  "st-cancelled-border": ["#b5b5ba", "#4a4f5c"],
  "st-cancelled-text": ["#5e5e66", "#9aa0ac"],
  // 需退款拿珊瑚红、待付款拿紫（跟原来对调过）：这一整套里红是最扎眼的一档，
  // 给「欠着一笔钱没退」比给「等着收钱」更该抢眼 —— 前者是我们欠人的。
  "st-needrefund-bg": ["#fbe9e7", "#33211f"],
  "st-needrefund-border": ["#eab3aa", "#5c3733"],
  "st-needrefund-text": ["#8a2f21", "#f0928a"],

  // —— 物主日历上「已排出去」的块：蓝。原来借的是已分配那一组，已分配改粉之后单拎出来 ——
  "booked-bg": ["#e3f0fb", "#1b2b3d"],
  "booked-border": ["#a9cdeb", "#2f4a68"],
  "booked-text": ["#1c4e78", "#8ab8e6"],

  // —— 物主那边「在等着」（已提意向、等管理员确认）——
  // 原来借的是待取资源那一组琥珀色，待取资源改粉之后单拎出来，物主页的样子不变
  "await-bg": ["#fdf0dc", "#33291a"],
  "await-border": ["#e9c68a", "#5a462a"],
  "await-text": ["#7a5312", "#e0b169"],

  // —— 日历上的底色 ——
  "weekend-bg": ["#fdefdb", "#2f2718"],
  "peak-bg": ["#e9e0fb", "#2b2440"],
  "peak-stripe": ["#f4efff", "#221d33"],
  "peak-hint": ["#a48ee0", "#6d5aa8"],
  "assigned-tint": ["#f2f9f4", "#1b2620"],
  "row-tint": ["#eef4fa", "#1e2530"],
  /** 分配时点亮「这几个资源上一单在哪儿」的那圈光 */
  "prev-use": ["#e2a03f", "#c9922f"],

  // —— 管理员（排期总览色块的边框）——
  // 只有**非主要管理员**的单才上色（主要管理员 = 大多数单子，保持原样），见 lib/orderFrame.ts。
  // 按管理员加入的先后轮着取。**避开了已经有含义的颜色**：蓝（选中 / 链接）、
  // 琥珀（--prev-use「上一单在这儿」）、紫（peak 日）、红（冲突 / 危险），
  // 以及订单状态底色那几个色系 —— 边框跟它们撞了就读不出是哪个意思
  // 颜色压过饱和度、往底色那边靠（2026-10-08：原来的洋红太扎眼），只要看得出「这块不一样」就够。
  // admin-1（现在就是 Admin1）2026-12-04 从豆沙粉改成金棕：已分配改成了玫瑰粉，粉边框在已分配的单上
  // 就认不出来了。金棕压得比 --prev-use 的琥珀暗、比周末底色深，不跟它们混。
  // admin-3 原来是茶褐，跟新的金棕太近，换成橄榄绿（还没有第三个管理员，没人受影响）
  "admin-1": ["#b08a3e", "#a4823f"],
  "admin-2": ["#6fb0a6", "#4e8f86"],
  "admin-3": ["#9aa05a", "#7d8248"],
  "admin-4": ["#8d97a8", "#7a8496"],
  // 同一个色系的浅底 + 深字，给「谁的客人」那个小标签用（lib/orderFrame.ts 的 adminTagColors）。
  // 底色压得很浅（标签挤在表格里，深了一列全是色块），字往深里压，保证认得出字
  "admin-1-tint": ["#f6eedb", "#30281a"],
  "admin-1-ink": ["#7d5e1c", "#dcbc7c"],
  "admin-2-tint": ["#e6f3f1", "#1f3230"],
  "admin-2-ink": ["#3b7a71", "#8fcbc2"],
  "admin-3-tint": ["#f1f2e2", "#2a2c1c"],
  "admin-3-ink": ["#5f6427", "#c4c98d"],
  "admin-4-tint": ["#eceef2", "#272b33"],
  "admin-4-ink": ["#55607a", "#aab3c4"],
  /** Beta 地点的单子的边框（不分管理员，压过上面那几个），见 lib/orderFrame.ts 的 frameColor。
   *  比管理员那几个饱和：满屏 Alpha 单里要一眼挑出 Beta 的。青色避开了蓝（选中）和 admin-2 的灰绿 */
  "beta": ["#14a7c0", "#33b9cf"],
  // —— Epbeta logo（app/EpbetaLogo.tsx）——
  // 亮色 = B2（没有底板，蓝资源叠深蓝资源）；暗色 = B3（深蓝底板 + 白资源）。2026-12-04 用户定的：
  // 几套配色都留着，按亮暗色切。浏览器标签图标 app/icon.svg 是独立文件、读不到这些变量，
  // 在那边用 prefers-color-scheme 另写了一份（亮色是 B1：浅蓝底板）
  "brand-tile": ["transparent", "#0f2a4a"],
  "brand-card": ["#0f2a4a", "#ffffff"],
  "brand-card-back": ["#3b8fd9", "#3b8fd9"],
  "brand-snow": ["#9fd3f2", "#1e5fa8"],
  "brand-peak": ["#ffffff", "#9fd3f2"],
  "brand-chip": ["#f2c14e", "#f2c14e"],
  /** 字标里的 kon / i。芯片那个黄在白底上太淡，亮色下压深一点 */
  "brand-kon": ["#3b8fd9", "#5aa7ea"],
  "brand-chip-text": ["#e0a526", "#f2c14e"],
  /** 两套图形：没底板的（B2，资源放大到撑满）和带底板的（B1/B3 原尺寸，卡在底板里占得满）。
   *  不是颜色，但得跟底板一起切，所以放这儿 */
  "brand-flat": ["inline", "none"],
  "brand-tiled": ["none", "inline"],
  "notice-bg": ["#fdf3e3", "#2e2617"],
  "notice-border": ["#e9c893", "#5a482a"],
  "danger-soft-bg": ["#fff4e5", "#332a1a"],
  "danger-soft-border": ["#e0c0c0", "#54393a"],
  "scrollbar-thumb": ["0, 0, 0", "255, 255, 255"],
};

const vars = (i: 0 | 1) =>
  Object.entries(TOKENS)
    .map(([k, v]) => `--${k}:${v[i]}`)
    .join(";");

/**
 * 塞进 <head> 的那段 CSS。
 * 暗色写两遍是故意的：一遍给「跟系统走」，一遍给「手动选了暗色」。
 * `:not([data-theme="light"])` 保证手动选了亮色时系统的偏好不会又把它掰回去。
 */
/**
 * 每天换一个主题色（2026-12-05 用户要的：「每天都不太一样，没那么无聊」；当晚又要「多做一点、随机出现」）。
 * 只换「强调色」这三个 token：选中的那天（day-pick / on-day-pick）、开关打开（switch-on）。
 * 第 0 套就是上面 TOKENS 里原来那套橘黄。
 * 避开已经有含义的颜色：紫（高峰日）、青（Beta 边框）、红（跌 / 危险）。
 * 哪天用哪套：<head> 里的脚本按**浏览器本地日期**算（accentIndexFor），挂 data-accent 在 <html> 上；
 * 不在服务端算，服务器在 UTC，跨日那几小时会跟手机上的「今天」对不上。
 * 「随机」是按日期打散的伪随机：同一天怎么刷新都是同一套（不是每打开一次跳一个色），相邻两天一定不一样。
 */
export const ACCENTS: { name: string; pick: [string, string]; on: [string, string] }[] = [
  { name: "橘黄", pick: ["#b8690f", "#e3a961"], on: ["#ffffff", "#1d1404"] },
  { name: "珊瑚", pick: ["#c2502f", "#f2967a"], on: ["#ffffff", "#2a120b"] },
  { name: "松绿", pick: ["#2f7d3a", "#86cf8e"], on: ["#ffffff", "#0e2111"] },
  { name: "海蓝", pick: ["#2361b0", "#82b2ee"], on: ["#ffffff", "#0b1a2e"] },
  { name: "玫瑰", pick: ["#b5386a", "#f08fb5"], on: ["#ffffff", "#2b0f1b"] },
  { name: "芥黄", pick: ["#8f7a12", "#d9c25a"], on: ["#ffffff", "#211c04"] },
  { name: "琥珀", pick: ["#a86f00", "#f0c04a"], on: ["#ffffff", "#241900"] },
  { name: "橄榄", pick: ["#5e7024", "#b5c96e"], on: ["#ffffff", "#171c08"] },
  { name: "栗棕", pick: ["#8a4b2a", "#d9a07e"], on: ["#ffffff", "#24130a"] },
  { name: "天蓝", pick: ["#1f6fb0", "#7cc0f0"], on: ["#ffffff", "#0a1d2c"] },
  { name: "石青", pick: ["#44607a", "#9db6cf"], on: ["#ffffff", "#111a24"] },
  { name: "墨绿", pick: ["#1f6b4f", "#7fcca8"], on: ["#ffffff", "#0a2018"] },
  { name: "青柠", pick: ["#4f7f14", "#a8d66b"], on: ["#ffffff", "#142108"] },
  { name: "咖啡", pick: ["#6f5543", "#c4a58f"], on: ["#ffffff", "#1f1711"] },
  // 2026-12-05 用户：「整点我想不到的颜色」，再加一批大胆点的
  { name: "抹茶", pick: ["#5f7d2e", "#b9d27a"], on: ["#ffffff", "#171f0a"] },
  { name: "雾霾蓝", pick: ["#4f6f8f", "#a9c0d8"], on: ["#ffffff", "#121b25"] },
  { name: "焦糖", pick: ["#a0591c", "#e8ad6e"], on: ["#ffffff", "#25150a"] },
  { name: "薄荷", pick: ["#23805f", "#9df0cf"], on: ["#ffffff", "#08251b"] },
  { name: "莓果", pick: ["#8e2050", "#e86d9e"], on: ["#ffffff", "#2a0816"] },
  { name: "电光柠檬", pick: ["#6f7f00", "#e4f53a"], on: ["#ffffff", "#1a1f00"] },
  { name: "橘子汽水", pick: ["#cc4e14", "#ff9a5c"], on: ["#ffffff", "#2a1204"] },
  { name: "蜜桃", pick: ["#bd5b3a", "#ffb08f"], on: ["#ffffff", "#2b140b"] },
  { name: "赤陶", pick: ["#a14a32", "#e59a80"], on: ["#ffffff", "#25110b"] },
  { name: "钴蓝", pick: ["#1f4fd0", "#8aa6ff"], on: ["#ffffff", "#0b1430"] },
];

// 从这天开始往后逐天排（2025-11-08）。更早的日子用不上，直接取打散后的值
const ACCENT_ANCHOR = 20400;

/** 把天数打散成一个看着随机的整数（同一天永远一样） */
function accentHash(n: number): number {
  let h = Math.imul(n, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

/** 本地日期 → 天数 → 第几套。从固定起点逐天往后排，跟前一天撞了就挪到下一套，所以相邻两天一定不一样 */
function accentIndexForDays(days: number): number {
  const k = ACCENTS.length;
  if (days < ACCENT_ANCHOR) return accentHash(days) % k;
  let prev = -1;
  for (let n = ACCENT_ANCHOR; n <= days; n++) {
    let i = accentHash(n) % k;
    if (i === prev) i = (i + 1) % k;
    prev = i;
  }
  return prev;
}

export function accentIndexFor(y: number, m: number, d: number): number {
  return accentIndexForDays(Math.floor(Date.UTC(y, m - 1, d) / 86400000));
}

/** <head> 里同步跑的那段脚本：首屏就带上，不闪。脚本里不能 import，跟上面 accentHash / accentIndexForDays 同一套算法手抄一遍
 *  （别用 Function.toString 嵌：正式构建会把变量名压缩掉）。lib/accent.test.ts 拿几年的日子逐天对两边一样 */
export function accentScript(): string {
  return (
    `try{var k=${ACCENTS.length},a=${ACCENT_ANCHOR},t=new Date(),` +
    "d=Math.floor(Date.UTC(t.getFullYear(),t.getMonth(),t.getDate())/864e5)," +
    "H=function(n){var h=Math.imul(n,2654435761)>>>0;h^=h>>>15;h=Math.imul(h,2246822519)>>>0;h^=h>>>13;return h>>>0},p;" +
    "if(d<a)p=H(d)%k;else{p=-1;for(var n=a;n<=d;n++){var i=H(n)%k;if(i===p)i=(i+1)%k;p=i}}" +
    "document.documentElement.setAttribute('data-accent',String(p))}catch(e){}"
  );
}

/** 每套强调色的 CSS。亮 / 暗各一遍，暗色跟 themeCss 一样写两遍（跟系统 / 手动选了暗色）；选择器都比 themeCss 的多一个属性，压得住 */
export function accentCss(): string {
  return ACCENTS.map((a, i) => {
    const v = (j: 0 | 1) => `--day-pick:${a.pick[j]};--switch-on:${a.pick[j]};--on-day-pick:${a.on[j]}`;
    const sel = `:root[data-accent="${i}"]`;
    return (
      `${sel}{${v(0)}}` +
      `@media (prefers-color-scheme: dark){${sel}:not([data-theme="light"]){${v(1)}}}` +
      `${sel}[data-theme="dark"]{${v(1)}}`
    );
  }).join("");
}

export function themeCss(): string {
  return [
    `:root{color-scheme:light;${vars(0)}}`,
    `@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){color-scheme:dark;${vars(1)}}}`,
    `:root[data-theme="dark"]{color-scheme:dark;${vars(1)}}`,
  ].join("");
}
