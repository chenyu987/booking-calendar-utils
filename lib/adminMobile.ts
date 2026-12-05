// admin 后台在手机窄屏下的布局。
//
// 桌面是「侧边栏 | 内容」横排，侧边栏是鼠标拖宽度的。手机上
// 侧边栏就把 400px 宽的屏幕吃掉一大半，内容被挤成一个字一列，而且手指拖不动那根条。
// 所以窄屏下：
//   · 侧边栏变成左边滑出来的抽屉，开关浮在页面标题左边（原来是 ☰，2026-12-04 换成了 logo 图标；开关状态在 ResizableNav）。
//     原来顶上单独一条「☰ Admin 后台」顶栏，占一行又没内容，2026-12-02 用户让去掉：
//     ☰ 绝对定位在内容区左上角，跟标题同一行，每页的 h1 往右让出位置
//   · 排期总览日历右边那根改每行几天的竖条藏掉（手指拖不动）
//   · 内容占满宽度；宽表格包 <MobileScroll>，在自己的框里横滑，不把整页撑宽
//
// 只有 CSS、只在 @media 里：桌面上一条规则都不命中，样子一点不变。
// 抽屉宽度要压过 ResizableNav 内联的 width（来自 cookie），所以带 !important。
// 抽屉跟着内容宽（max-content，右边留 20px），右边露出压暗的页面，点那儿就收（2026-12-04 用户定的）。
// 来回改过：写死 240 太宽 → 跟内容走（max-content）太窄 → 铺满整屏（加了右上角 ✕）用户嫌丑 → 现在这样。
// 字号放大一档，手指好点。✕ 2026-12-05 去掉了：往左滑（app/admin/useEdgeDrawer.ts）或点右边压暗的页面收
export const MOBILE_BREAKPOINT = 768;

// 拼成数组再 join，不用 `模板串` + "..." 连加：Next 的编译器把那种写法常量折叠时
// 吞掉了中间一大段（实测产物里只剩 `@media (max-width:768.admin-main>main…`），整条规则失效
export const ADMIN_MOBILE_CSS = [
  "@media (max-width:" + MOBILE_BREAKPOINT + "px){",
  ".admin-shell{flex-direction:column;position:relative}",
  // top:10 / left:10 = .admin-main 的内边距，高 28 = 标题（20px 字）那一行的高：跟标题同一行、上下居中
  ".admin-topbar{display:flex!important;align-items:center;position:absolute;top:10px;left:10px;height:28px;z-index:900}",
  ".admin-main h1{margin-left:40px!important;line-height:28px}",
  ".admin-nav{position:fixed;top:0;left:0;bottom:0;z-index:1001;width:max-content!important;min-width:0;max-width:80vw;padding-right:20px!important;" +
    "overflow-y:auto!important;background:var(--bg);border-right:1px solid var(--border);box-shadow:4px 0 24px rgba(0,0,0,.18);" +
    "transform:translateX(-100%);transition:transform .2s ease,visibility 0s linear .2s;visibility:hidden}",
  // 收起时等用完再藏（visibility 晚 .2s），不然一松手就啪地没了，看不到滑回去
  ".admin-nav[data-open]{transform:none;visibility:visible;transition:transform .2s ease}",
  ".admin-nav a,.admin-nav button{font-size:19px!important}",
  // 顶上的 Epbeta 跟着放大，不然比菜单字还小（logo 字号写在内联样式里，用 zoom 整体放大）
  ".nav-brand{zoom:1.3}",
  ".admin-nav > div > div:not(:first-of-type){margin-bottom:16px!important}",
  ".admin-nav-backdrop[data-open]{display:block!important;position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.35)}",
  ".admin-nav-handle,.band-days-handle{display:none!important}",
  ".admin-main{overflow-x:auto}",
  // 宽表格包在 <MobileScroll> 里（app/admin/MobileScroll.tsx）：表格保持自己要的宽度，
  // 在框里左右滑；表格外面的标题、表单照屏宽排、会换行
  ".m-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}",
  ".m-scroll-inner{min-width:var(--m-min)}",
  // 输入框 / 下拉别超过屏宽（Match 页那个「选 Resource」下拉选项很长，会把框撑出屏外）
  ".admin-main select,.admin-main input{max-width:100%}",
  // 排期总览：筛选那一排换行；资源面板展开时浮在日历上，收起后只剩那根 14px 的条
  // 表单在排版里「隐身」（display:contents）：几个下拉和表单外面那个类型开关排成一串一起换行，
  // 类型补到上一行的空位里。不然表单整块先换行、类型单独掉到最底下一行（2026-12-01 用户要挪上去）。
  // !important：FilterForm 身上有行内的 display:flex
  ".ov-filters{flex-wrap:wrap}.ov-filters>form{display:contents!important}",
  // 排期总览手机版顶上那几块的节奏（2026-12-05 用户嫌一会儿空一大截、一会儿挤）：
  // 标题行上下居中、不带外边距（iPhone 上原生下拉比字高，按 baseline 排会把整行撑高）；
  // 筛选展开时自己带下边距，收起时整个没了、不留空
  ".ov-titlebar{align-items:center!important;row-gap:8px;column-gap:8px!important;flex-wrap:nowrap!important}.ov-titlebar h1{margin-top:0!important;margin-bottom:0!important;white-space:nowrap}",
  // 标题行右边：筛选图标在左、切换人的胶囊在最右（2026-12-05 用户要的）。手机上筛选只留图标，有筛选生效时右上角小数字
  ".ov-tools{order:2;margin-left:auto}.ov-admin{order:3}",
  ".ov-filter-text{display:none}.ov-filter-btn{padding:0!important;width:32px}.ov-filter-badge{display:block!important}",
  ".ov-filters{margin-bottom:10px}",
  // Provider 管理「新增」那排的「地址 ▾」浮出来的小面板：桌面上贴着按钮往右长 260px，手机上按钮换行到靠右，
  // 面板伸出屏外（599px），右半边点不着。手机上改成左右各留 16px 铺满屏宽；top 不设 = 还在按钮正下方
  ".addr-pop-panel{position:fixed!important;left:16px!important;right:16px!important;width:auto!important;top:auto!important;box-sizing:border-box}",
  "#resource-panel[data-expanded]{position:fixed;top:0;left:0;bottom:0;z-index:800;" +
    "width:min(320px,88vw)!important;margin:0!important;padding:10px;box-sizing:border-box;" +
    "overflow-y:auto;background:var(--bg);border-right:1px solid var(--border);box-shadow:4px 0 16px rgba(0,0,0,.15)}",
  // 贴顶的浮条（分配浮动条、多选条、出错提示…，都带 top-pin）层级压过展开的资源面板（800），但低于导航抽屉（1000+）。
  // 原来还往下挪到 53px 给顶栏让位，顶栏去掉了（2026-12-02），回到桌面那个 top:8px
  ".top-pin{z-index:850!important}",
  // 分配浮动条（真的那条和点下去先抢画的那条，两边同一套）内容要 600px 上下，手机屏一半宽都不到：
  // 「正在分配：谁」独占第一行，按钮往下换行。不换行的话名字被挤成 0、右边几个按钮出了屏
  // 宽度要写死：fixed + 换行的话浏览器按最窄的排法收缩，一样东西一行、竖着摞五行
  ".assign-bar{flex-wrap:wrap;row-gap:6px;width:calc(100vw - 16px);max-width:none!important;box-sizing:border-box}",
  ".assign-bar>span:first-child{flex-basis:100%}",
  "}",
].join("");

/**
 * 服务端按 User-Agent 猜是不是手机：排期总览只决定首屏画手机版还是日历，
 * 挂上以后以真实屏宽为准（app/admin/overview/useIsMobile.ts）。
 * 放这儿不放 useIsMobile.ts：那个是 "use client" 模块，服务端 import 到的是个客户端引用，调不了
 */
export function looksLikePhone(userAgent: string | null | undefined): boolean {
  return /iPhone|iPod|Android.*Mobile|Mobile Safari|Windows Phone/i.test(userAgent ?? "");
}
