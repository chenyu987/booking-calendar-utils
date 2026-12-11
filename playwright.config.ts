import { defineConfig, devices } from "@playwright/test";
import { E2E_BASE, E2E_PORT } from "./tests/e2e/base";

// 浏览器测试。**跑在 GitHub 的机器上**（CI 里临时开一台，跑完销毁），
// 不碰任何人的日常浏览器。
//
// 为什么需要它：这个项目最容易反复出问题的那类 bug —— 进出分配态错开几像素、
// 点下去没有即时反馈、Esc 之后残留蓝边 —— 全都只有真渲染出来才量得到，
// 纯逻辑的单元测试和 Route Handler 的集成测试一条都盖不到。
//
// 数据走内存假库（E2E=1 时 next.config.js 把 lib/supabase 换掉），不连真库。
export default defineConfig({
  testDir: "./tests/e2e",
  // 只跑 .spec.ts；seed.ts / supabaseStub.ts 是给构建用的，不是测试
  testMatch: /.*\.spec\.ts/,
  // 这些断言量的是像素和时序，并发跑会互相影响（共用一个 dev server 和同一份
  // 内存数据），老老实实串行
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: E2E_BASE,
    // 失败时留下截图和 trace，CI 上出问题不用靠猜
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    // 窗口够宽，色块才不会被挤到换行，坐标才稳定
    viewport: { width: 1600, height: 900 },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // 「添加到程序坞」的 Safari 应用是 WebKit：同一份 CSS 在它那儿高度不一样（金额框比一行字高 0.9px，
    // 进分配态「男…女…」整行往下掉，2026-12-10），Chromium 里量不出来。只跑「几何不许变」那一组，
    // 别的测时序 / 交互的没必要再跑一遍
    //
    // **只在本机（Mac）跑，GitHub 的 CI 上不跑**（2026-12-11）：Linux 上的 WebKit 用的是另一套字体，
    // 「·」进出分配态横着差 0.7px —— Mac 上量是 0，用户的 Safari 跟 Mac 这套是同一个环境。
    // #218 把它加进 CI 之后 main 上每次都红在这一条，部署被跳过、线上停了两天没人发现。
    // 推送前钩子在 Mac 上跑全套，WebKit 这组照样拦得住
    ...(process.env.CI ? [] : [{ name: "webkit", use: { ...devices["Desktop Safari"] }, grep: /几何不许变/ }]),
  ],
  webServer: {
    // 用 next start 跑构建产物，不用 dev：dev 每个页面首次访问都要现编译，
    // 第一条测试会等好几秒，还容易在 CI 上超时
    command: `npm run build:e2e && npx next start -p ${E2E_PORT}`,
    url: `${E2E_BASE}/admin/overview`,
    // 推送前的钩子设 E2E_FRESH：必须自己现构建一份。复用的话，端口上要是别的 worktree 留下的服务器，
    // 测的就是别人的分支，绿了也不算数
    reuseExistingServer: !process.env.CI && !process.env.E2E_FRESH,
    timeout: 180_000,
    env: {
      E2E: "1",
      // 假库不看这两个值，但 lib/supabase.ts 在没被替换的代码路径上会校验，
      // 给个占位免得构建报错
      NEXT_PUBLIC_SUPABASE_URL: "https://e2e.placeholder.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "e2e-placeholder",
    },
  },
});
