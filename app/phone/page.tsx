// 在电脑上看后台的手机版：一块 390×844 的「手机屏」，里面就是真的后台页面。
//
// 为什么用 iframe 而不是加个「强制手机版」的参数：手机版不只是排期总览换了排法，
// 整个后台的壳（☰ 顶栏、抽屉导航）也是按屏宽切的（lib/adminMobile.ts 的 @media）。
// 参数只能管排期总览，壳还是电脑的 —— 看着就是「左边侧边栏 + 一条窄列表」，不是手机上的样子
// （2026-12-01 试过，用户说没刚才好看）。iframe 里的屏宽就是 390，所有 @media 都按手机走，
// 外面窗口多宽都不影响。
//
// 这一页本身不碰数据，不用登录拦；框里的 /admin/... 照旧走 middleware 的登录。
// ?path= 换框里开哪一页（只认 /admin 开头的，别的一律退回排期总览）。
export default async function PhonePreview(props: { searchParams: Promise<{ path?: string }> }) {
  const { path } = await props.searchParams;
  const src = path && path.startsWith("/admin") && !path.startsWith("//") ? path : "/admin/overview";
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        justifyContent: "center",
        alignItems: "flex-start",
        padding: "16px 0",
        background: "var(--surface-2)",
      }}
    >
      <iframe
        src={src}
        title="手机版预览"
        style={{
          width: 390,
          height: 844,
          maxHeight: "calc(100vh - 32px)",
          border: "1px solid var(--border-strong)",
          borderRadius: 24,
          background: "var(--bg)",
          boxShadow: "0 8px 30px rgba(0,0,0,.15)",
        }}
      />
    </main>
  );
}
