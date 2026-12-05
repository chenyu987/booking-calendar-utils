import { cookies } from "next/headers";
import { themeCss, parseTheme, THEME_COOKIE, TOKENS } from "@/lib/theme";
import UpdateNotice from "./UpdateNotice";
import ServiceWorker from "./ServiceWorker";
import { MOBILE_BREAKPOINT } from "@/lib/adminMobile";

// 从 iPhone 主屏幕打开时顶上空出多少（px），让开 iOS 26 状态栏下面那段模糊。
// 截图量出来模糊大约往下拖 40pt，留足余量取 52（「刚好够」换台手机就不够）
const STANDALONE_TOP = 52;

// 主屏幕打开时那几条让位的规则。两种认法都挂：媒体查询（安卓、manifest 写了 standalone 的）
// 和 <html data-standalone>（下面 <head> 里的脚本按 navigator.standalone 设，iOS 靠这个）
function standaloneCss() {
  const rules = (p: string) =>
    p + "body{padding-top:" + STANDALONE_TOP + "px}" +
    p + ".admin-nav{padding-top:" + STANDALONE_TOP + "px!important}" +
    p + ".top-pin{top:" + (STANDALONE_TOP + 8) + "px!important}" +
    p + ".m-day-strip{top:" + STANDALONE_TOP + "px!important}" +
    p + "#resource-panel[data-expanded]{top:" + STANDALONE_TOP + "px!important}" +
    // 顶上那 STANDALONE_TOP 钉一块实底（页面底色）：往下滚时内容从它下面过、不从 iOS 那段模糊里穿过。
    // 模糊盖在一整块同色上就看不出来了 —— 这是唯一能让它「消失」的办法（2026-12-05 用户还嫌糊）。
    // 层级压过贴顶的日期条（5）、浮条（850），低于导航抽屉（1000+，抽屉自己让开了这一段）
    p + "body::before{content:'';position:fixed;top:0;left:0;right:0;height:" + STANDALONE_TOP + "px;background:var(--bg);z-index:950;pointer-events:none}";
  return (
    "@media (display-mode: standalone) and (max-width:" + MOBILE_BREAKPOINT + "px){" + rules("") + "}" +
    "@media (max-width:" + MOBILE_BREAKPOINT + "px){" + rules(":root[data-standalone] ") + "}"
  );
}

export const metadata = {
  title: "Epbeta",
  description: "物品匹配与订单管理",
  // 加到 iPhone 主屏幕时图标下面写的名字。图标本身是 app/apple-icon.png（Next 按文件名自动挂）。
  // 从主屏幕打开时 iPhone 不带 Safari 的地址栏，顶上状态栏（时间、电量那一条）默认是半透明的，
  // 页面内容透上去糊成一片（2026-12-04 用户说「上面是模糊掉的」）。statusBarStyle: "default"
  // = 状态栏是实底，页面从它下面开始
  appleWebApp: { title: "Epbeta", capable: true, statusBarStyle: "default" },
};

// 状态栏 / 浏览器顶栏的颜色跟页面底色一样（亮色白、暗色深灰），看着是一整块。
// 跟的是系统的亮暗色：这是 <meta> 标签，读不到后台设置里选的主题
export const viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: TOKENS.bg[0] },
    { media: "(prefers-color-scheme: dark)", color: TOKENS.bg[1] },
  ],
};

export default async function RootLayout(
  {
    children,
  }: {
    children: React.ReactNode;
  }
) {
  // 服务端就把选好的主题写进 <html>：放到客户端再挂的话，首屏会先按亮色画一遍
  // 再刷成暗色，闪一下。没选过就不写这个属性，交给 prefers-color-scheme
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <html
      lang="zh"
      data-theme={theme ?? undefined}
      // overscrollBehaviorX：横向滑到头之后别把手势交给浏览器。
      // 排期总览要大量左右滑，一不留神用过头就触发 Chrome 的「返回上一页」，
      // 整个页面就跳走了。Google Sheet 也是靠这个属性挡掉的。
      // 写在 <html> 上：按规范只有根元素的 overscroll-behavior 会传播到视口，
      // 写在 body 上不传播。
      // color-scheme 交给 CSS 里的 :root 管（跟着主题走），这儿只留滑动那条
      style={{ overscrollBehaviorX: "none" }}
      // <head> 里的脚本在水合之前给 <html> 加了 data-standalone，别报不匹配
      suppressHydrationWarning
    >
      <head>
        {/* 藏掉 Chrome 给 <input list> 画的那个 ▾ 按钮：色块里那个地点名框只有
            几十像素宽，一个 ▾ 就占掉一大截还挡字。藏了之后补全照样有。
            放这儿是因为项目没有全局样式表（全是内联样式），而这条规则四个页面都要。
            用 dangerouslySetInnerHTML：JSX 会把属性选择器里的引号转义成 &quot;，
            那条 CSS 就成了死的 —— 这个坑踩过一次（#21）。 */}
        <style
          dangerouslySetInnerHTML={{
            __html:
              // 两套配色的变量。必须排在最前面：后面那些规则要用这里的 var()
              themeCss() +
              "input.location-input::-webkit-calendar-picker-indicator{display:none!important}" +
              // 日期条上的空备注：平时完全看不见，鼠标移上去才浮出一条虚线。
              // 这条必须是 CSS 的 :hover，不能用 React state —— 点进去编辑时这个
              // div 被输入框换掉了，鼠标移走时它已经不在，onMouseLeave 永远不会
              // 触发，hover 就永久卡在 true，虚线赖着不走
              ".day-note-empty:hover{border-bottom-color:var(--border-strong)}" +
              ".day-note-empty.day-note-peak:hover{border-bottom-color:var(--peak-hint)}" +
              // 表单控件跟着主题走。原生控件默认是浅色的，暗色下会白得刺眼
              "input,select,textarea,button{font:inherit;color:var(--text);background:var(--surface)}" +
              // 弹框背后压一层。浏览器默认的 ::backdrop 才 10% 黑，暗色下几乎
              // 看不出框和页面的界线
              "dialog::backdrop{background:rgba(0,0,0,.45)}" +
              // 分配态里撤销资源的那个叉：平时看不见也点不到，鼠标移到这个资源上
              // 才浮出来。它是绝对定位的，所以出现/消失都不挤动别的东西 ——
              // 原来它老老实实排在名字后面，一进分配模式后面全右移 14px
              ".assign-card-x{opacity:0;pointer-events:none;transition:opacity .12s}" +
              ".assign-card:hover .assign-card-x{opacity:1;pointer-events:auto}" +
              "input[type=date]::-webkit-calendar-picker-indicator{filter:var(--picker-filter,none)}" +
              ':root[data-theme="dark"]{--picker-filter:invert(1) opacity(.6)}' +
              "@media (prefers-color-scheme: dark){:root:not([data-theme=\"light\"]){--picker-filter:invert(1) opacity(.6)}}" +
              // 从 iPhone 主屏幕打开（standalone）时，iOS 26 在状态栏下面再盖一段淡出模糊，网站关不掉（WebKit bug 301994）。
              // 让开它：顶上空出 STANDALONE_TOP，标题从模糊区下面开始；往下滚时内容用过去被模糊是系统正常样子。
              // 贴顶的东西（导航抽屉、分配浮动条这些 top-pin、手机排期总览的日期条）跟着往下挪。浏览器里打开、Mac 上「添加到程序坞」都不命中
              standaloneCss(),
          }}
        />
        {/* 认「从主屏幕打开」：iOS 上 display-mode 媒体查询不一定对得上（manifest 没写 display），
            navigator.standalone 是 iOS 自己的、一定对。在 <head> 里同步跑，首屏就带上，不闪 */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(navigator.standalone||matchMedia('(display-mode: standalone)').matches)" +
              "document.documentElement.setAttribute('data-standalone','')}catch(e){}",
          }}
        />
      </head>
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          margin: 0,
          background: "var(--bg)",
          color: "var(--text)",
        }}
      >
        {children}
        {/* 部署了新版本时底部冒出「有新版本 · 刷新」，每一页都挂着 */}
        <UpdateNotice />
        {/* 能「安装成应用」+ 断网时的离线页（public/sw.js） */}
        <ServiceWorker />
      </body>
    </html>
  );
}
