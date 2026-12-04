import type { MetadataRoute } from "next";

// 「添加到主屏幕」用的（安卓 Chrome 读这个；iPhone Safari 读 app/apple-icon.png 和 layout 里的 appleWebApp）。
// 主屏幕图标是添加那一刻存下来的一张图，之后不会跟着亮暗色变，所以只做了亮色那一套（B1：浅蓝底板 + 深蓝资源）。
// 图形跟 app/icon.svg 一样，PNG 是从它的亮色版导出的；改 logo 记得重新导出这三张
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Epbeta",
    short_name: "Epbeta",
    // 不写 start_url / display：点主屏幕图标打开的是添加时那一页，照常在浏览器里开（有地址栏、能后退）。
    // standalone 会把地址栏去掉，后台好几页没有自己的返回按钮
    background_color: "#ffffff",
    theme_color: "#ffffff", // 跟页面底色一样（layout.tsx 的 viewport.themeColor），状态栏不会是一条浅蓝
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
