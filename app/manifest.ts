import type { MetadataRoute } from "next";

// 「添加到主屏幕」/「安装应用」用的（安卓 Chrome、电脑上的 Chrome / Edge 读这个；
// iPhone Safari 读 app/apple-icon.png 和 layout 里的 appleWebApp）。能装成应用还要 public/sw.js。
// 主屏幕图标是添加那一刻存下来的一张图，之后不会跟着亮暗色变，所以只做了亮色那一套（B1：浅蓝底板 + 深蓝资源）。
// 图形跟 app/icon.svg 一样，PNG 是从它的亮色版导出的；改 logo 记得重新导出这三张
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Epbeta",
    short_name: "Epbeta",
    description: "物品匹配与订单管理",
    // 不写 start_url：点图标打开的是安装时那一页（后台的人从排期总览装，物主从 /provider 装，各开各的）。
    // id 和 scope 定成 "/"：从哪一页装都是同一个应用，在后台、登录页、物主页之间跳来跳去都还在应用窗口里
    id: "/",
    scope: "/",
    // minimal-ui 而不是 standalone：单独开一个窗口（像个应用），但留着「后退 / 刷新」——
    // 后台好几页没有自己的返回按钮，standalone 把这两个也去掉了。
    // iPhone 不认 minimal-ui，它走 layout 里的 appleWebApp.capable（全屏，靠右滑返回）
    display: "minimal-ui",
    background_color: "#ffffff",
    theme_color: "#ffffff", // 跟页面底色一样（layout.tsx 的 viewport.themeColor），状态栏不会是一条浅蓝
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
