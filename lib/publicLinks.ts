// 对外页面的入口（首页「对外页面」那一节）。后台右边原来那道帘子 2026-12-01 去掉了，
// 现在只有首页用；加一个页面只改这里。
export const PUBLIC_LINKS = [
  { href: "/customer", label: "我要租借", desc: "Customer 登录后发需求、看自己的订单" },
  // 物主只有一个落脚点：看需求提意向、挂资源、改资料全在 /provider
  { href: "/provider", label: "我有资源", desc: "Provider 登录后挂资源、看需求、提意向" },
] as const;
