// 现在线上跑的是哪一版（构建时定的，见 next.config.js 的 APP_BUILD_VERSION）。
// 浏览器里的「有新版本」提醒（app/UpdateNotice.tsx）隔一阵来问一次，跟自己身上那个比。
// 不要登录：客户、物主的页面也挂着这条提醒，而且版本号不是秘密。
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { v: process.env.NEXT_PUBLIC_APP_VERSION ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
