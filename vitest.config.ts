import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    // 浏览器测试归 Playwright 管（tests/e2e/*.spec.ts）。vitest 默认连 *.spec.ts
    // 一起捞，捞到之后因为没有浏览器环境直接报错 —— 两边的地盘划清楚
    // .next-e2e：浏览器测试的构建产物，standalone 里带着一整份 node_modules（next 自己的 *.test.js 也在里面）。
    // CI 上两个 job 各用各的机器碰不到；本机推送钩子先跑过浏览器测试的话，vitest 就会把它们捞进来报错
    exclude: ["**/node_modules/**", "tests/e2e/**", ".next/**", ".next-e2e/**"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
});
