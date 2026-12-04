"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { clampNavWidth, DEFAULT_NAV_WIDTH, NAV_CONTENT_WIDTH } from "@/lib/navWidth";
import Link from "next/link";
import { EpbetaLogo, EpbetaMark } from "../EpbetaLogo";

// 收起后鼠标停到标题左边那个 logo 上多久才滑出导航：鼠标路过不该把它弹出来
const PEEK_DELAY_MS = 80;
// 滑出 / 滑回的动画
const SLIDE = "transform .22s cubic-bezier(.2,.8,.2,1)";
// 收起后 logo 图标放在页面标题左边，标题往右让出这么多（图标 22 + 空 12）
const COLLAPSED_TITLE_INDENT = 34;

// 收起钮平时淡，鼠标移到侧栏上才清楚：一直很显眼的话，左上角又成了两个东西抢眼。
// 必须走 dangerouslySetInnerHTML，见 CLAUDE.md
const NAV_HEADER_CSS =
  ".nav-collapse{opacity:.45;transition:opacity .12s}" +
  ".admin-nav:hover .nav-collapse,.nav-collapse:focus-visible{opacity:1}" +
  ".nav-collapse:hover{background:var(--surface-2)!important}" +
  // 手机上侧栏是抽屉，没有「收起」这回事（点外面就关了）；浮出、标题旁边那个 logo 也都是桌面的事
  "@media (max-width:768px){.nav-collapse,.nav-collapsed-logo{display:none!important}}" +
  // 收起后的导航：桌面上脱离排版、藏在屏幕左边外面，浮出时滑进来盖在内容上（不挤内容）。
  // 写成 CSS 而不是内联样式：手机抽屉那套（lib/adminMobile.ts）也在管 .admin-nav 的位置和显隐，
  // 内联的 visibility 会压过它，收起状态下手机抽屉就打不开了。visibility 晚一拍再藏，
  // 不然滑回去的动画还没走完它就没了；藏起来是为了 Tab 键不会走进看不见的导航里
  "@media (min-width:769px){" +
  ".admin-nav[data-collapsed]{position:fixed;top:0;left:0;bottom:0;z-index:950;overflow-x:hidden!important;overflow-y:auto!important;" +
  "background:var(--bg);border-right:1px solid var(--border);box-shadow:4px 0 16px rgba(0,0,0,.12);" +
  "transform:translateX(-102%);visibility:hidden;transition:" + SLIDE + ",visibility 0s linear .22s}" +
  ".admin-nav[data-collapsed][data-peek]{transform:none;visibility:visible;transition:" + SLIDE + ",visibility 0s}" +
  "}" +
  "@media (prefers-reduced-motion:reduce){.admin-nav[data-collapsed]{transition:none!important}}";

// 收起时每页标题往右让出 logo 的位置。注入一条规则而不是改各页的 h1：十个页面的标题都是同一个
// pageTitleStyle、都在内容区最上面，一条规则全管住，展开时这条规则不渲染就自动撤了
const COLLAPSED_TITLE_CSS =
  "@media (min-width:769px){.admin-main h1{margin-left:" + COLLAPSED_TITLE_INDENT + "px!important}}";

// 侧边栏外壳 + 右边那根可拖拽的分隔条，外加顶上那一行：左边 logo（点它回主页），右边收起钮。
// 2026-12-04 用户定的：原来顶上是「← 返回主页」+ 分隔线 + logo，收起钮是骑在竖条上的小圆钮，
// 四样东西挤在左上角很乱。现在收成一行。
// 收起后**一条栏都不留**（2026-12-04 用户选的方案 B）：原来留一条 44px 窄栏只放 logo，底下一大截空白。
// 现在 logo 图标挪到页面标题左边，内容占满整宽。鼠标停到这个 logo 上，导航从左边滑出来
// 盖在内容上（不挤内容），移开就滑回去（用户定的：不用贴屏幕边，放到左上角就出来，要有动画）；
// 点 logo 是固定展开。
// 导航链接本身还是 layout（Server Component）渲染的，这里只当 children 收下来，
// 这个组件只管宽度状态和拖拽。

export default function ResizableNav({
  initialWidth,
  children,
}: {
  initialWidth: number;
  children: React.ReactNode;
}) {
  const [width, setWidth] = useState(initialWidth);
  // 收起前是多宽：点钮展开时回到这个宽度，不是一律回默认（拖到 220 的人展开还该是 220）
  const lastOpenRef = useRef(initialWidth > 0 ? initialWidth : DEFAULT_NAV_WIDTH);
  function remember(next: number) {
    setWidth(next);
    if (next > 0) lastOpenRef.current = next;
    // 直接写 cookie，不走 Server Action：拖拽本来就在客户端，走服务端等于
    // 每次松手都重渲染整个 admin 树。服务端下次渲染读这个值当初始宽度，
    // 所以跳页面不会丢、首屏也不会闪（localStorage 就会闪，服务端读不到）。
    document.cookie = `admin_nav_width=${next}; path=/; max-age=31536000`;
  }
  const dragRef = useRef<{ originX: number; originWidth: number } | null>(null);
  // 手机上侧边栏是个抽屉（样式在 lib/adminMobile.ts，桌面上这几样都不起作用）。
  // 开没开是纯客户端状态：点一下就该出来，不值得回服务端
  const [drawerOpen, setDrawerOpen] = useState(false);
  // 收起时浮出来的那一下（纯客户端，跟宽度无关：浮出不改 cookie）
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function cancelPeekTimer() {
    if (peekTimer.current) clearTimeout(peekTimer.current);
    peekTimer.current = null;
  }
  useEffect(() => cancelPeekTimer, []);
  const pathname = usePathname();
  // 点了导航里的链接 = 换了页，抽屉 / 浮出的导航自己收起来，不然新页面还被它盖着
  useEffect(() => {
    setDrawerOpen(false);
    setPeek(false);
  }, [pathname]);
  useEffect(() => {
    if (!peek) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPeek(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [peek]);
  const collapsed = width === 0;
  const peeking = collapsed && peek;
  function expand() {
    cancelPeekTimer();
    setPeek(false);
    remember(lastOpenRef.current);
  }
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  function beginDrag(e: React.MouseEvent) {
    e.preventDefault();
    dragRef.current = { originX: e.clientX, originWidth: width };
    // 不锁住选中的话，拖的时候会把整页文字刷成蓝的
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    function widthAt(clientX: number) {
      const d = dragRef.current!;
      return clampNavWidth(d.originWidth + (clientX - d.originX));
    }

    function onMove(ev: MouseEvent) {
      if (!dragRef.current) return;
      setWidth(widthAt(ev.clientX));
    }

    function onUp(ev: MouseEvent) {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      if (!dragRef.current) return;
      const next = widthAt(ev.clientX);
      dragRef.current = null;
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      remember(next);
    }

    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }

  return (
    <>
      {/* 手机上标题左边那个 logo：点它滑出导航抽屉。桌面上 display:none，窄屏才露出来，
          浮在页面标题左边（.admin-topbar，lib/adminMobile.ts）。原来是个带框的 ☰，2026-12-04 用户让换成 logo，
          跟桌面收起侧栏时标题左边那个是同一个东西 */}
      <div className="admin-topbar" style={{ display: "none" }}>
        <button
          type="button"
          aria-label="打开导航"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(true)}
          style={{
            border: "none",
            background: "transparent",
            padding: 0,
            cursor: "pointer",
            display: "flex",
          }}
        >
          <EpbetaMark size={26} />
        </button>
      </div>
      <div
        className="admin-nav-backdrop"
        data-open={drawerOpen || undefined}
        onClick={() => setDrawerOpen(false)}
        style={{ display: "none" }}
      />
      {collapsed && (
        <>
          {/* 只在收起时渲染：展开了这条规则就不在，标题回原位 */}
          <style dangerouslySetInnerHTML={{ __html: COLLAPSED_TITLE_CSS }} />
          {/* 标题左边的 logo 图标：跟着页面滚（absolute，挂在 .admin-shell 上）。鼠标停上去滑出导航，点它固定展开。
              top / left = 内容区的内边距，跟标题同一行 */}
          <button
            type="button"
            className="nav-collapsed-logo"
            aria-label="展开导航"
            aria-expanded={false}
            title="展开导航"
            onClick={expand}
            onMouseEnter={() => {
              cancelPeekTimer();
              peekTimer.current = setTimeout(() => setPeek(true), PEEK_DELAY_MS);
            }}
            onMouseLeave={() => {
              cancelPeekTimer();
              // 已经滑出来了、鼠标却没进导航（比如滑到一半鼠标往右走了）：过一会儿自己收回去，
              // 不然它就一直开着。鼠标进了导航，这个计时器在导航的 onMouseEnter 里取消
              peekTimer.current = setTimeout(() => setPeek(false), 300);
            }}
            style={{
              position: "absolute",
              top: 11,
              left: 10,
              zIndex: 5,
              border: "none",
              background: "transparent",
              padding: 0,
              cursor: "pointer",
            }}
          >
            <EpbetaMark size={22} />
          </button>
        </>
      )}
      <nav
        className="admin-nav"
        data-open={drawerOpen || undefined}
        data-collapsed={collapsed || undefined}
        data-peek={peeking || undefined}
        onMouseEnter={cancelPeekTimer}
        onMouseLeave={() => setPeek(false)}
        // 收起时的位置、阴影、滑动全在上面那段 CSS 里，这里只给宽度（= 收起前的宽度）
        style={collapsed ? { width: lastOpenRef.current } : { width, flexShrink: 0, overflow: "hidden" }}
      >
        {/* 内容宽度固定，不跟着外壳缩。外壳 overflow:hidden 负责裁切，
            这样拖窄时文字是被切掉而不是换行——换行会把导航撑成好几行高。 */}
        <div
          style={{
            boxSizing: "border-box",
            width: "100%",
            minWidth: NAV_CONTENT_WIDTH + 32,
            padding: 16,
          }}
        >
          <style dangerouslySetInnerHTML={{ __html: NAV_HEADER_CSS }} />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
            {/* 滑出来的时候，点 logo = 固定展开（鼠标是从这个 logo 位置滑出导航的，再点一下就是「就开着吧」），
                右上角那个钮也是固定展开，两个都留着（2026-12-04 用户定的）。固定展开以后点 logo 回主页 */}
            <Link
              href="/"
              className="nav-brand"
              title={peeking ? "固定展开导航" : "回主页"}
              onClick={(e) => {
                if (!peeking) return;
                e.preventDefault();
                expand();
              }}
              style={{ color: "var(--text)", textDecoration: "none" }}
            >
              <EpbetaLogo fontSize={15} />
            </Link>
            <button
              type="button"
              className="nav-collapse"
              aria-label={peeking ? "固定展开导航" : "收起导航"}
              title={peeking ? "固定展开" : "收起导航"}
              onClick={() => (peeking ? expand() : remember(0))}
              style={{
                border: "none",
                background: "transparent",
                padding: 4,
                borderRadius: 6,
                color: "var(--text-muted)",
                cursor: "pointer",
                display: "flex",
              }}
            >
              <SidebarIcon pointRight={peeking} />
            </button>
            {/* 手机上抽屉铺满整屏，外面的遮罩点不到了，靠这个 ✕ 关。桌面上 display:none（lib/adminMobile.ts 里才打开） */}
            <button
              type="button"
              className="nav-drawer-close"
              aria-label="关闭导航"
              onClick={() => setDrawerOpen(false)}
              style={{
                display: "none",
                border: "none",
                background: "transparent",
                padding: 4,
                color: "var(--text-muted)",
                cursor: "pointer",
                fontSize: 20,
                lineHeight: 1,
              }}
            >
              ✕
            </button>
          </div>
          {children}
        </div>
      </nav>
      {!collapsed && (
        <div
          className="admin-nav-handle"
          onMouseDown={beginDrag}
          title="拖动调整侧边栏宽度"
          style={{
            width: 5,
            flexShrink: 0,
            cursor: "col-resize",
            // 这条 1px 线就是原来 nav 上的 borderRight，挪到手柄左边缘，
            // 位置不变但现在整根都能拖
            borderLeft: "1px solid var(--border)",
          }}
        />
      )}
    </>
  );
}

/** 侧栏开关的图标：一个窗口，左边一栏，里面一个箭头（收起朝左；滑出时是「固定展开」，朝右） */
function SidebarIcon({ pointRight = false }: { pointRight?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16" />
      <path d={pointRight ? "M14 10l2 2-2 2" : "M16 10l-2 2 2 2"} />
    </svg>
  );
}
