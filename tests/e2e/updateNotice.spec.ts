import { test, expect } from "@playwright/test";
import { E2E_BASE } from "./base";

// 「有新版本 · 刷新」（app/UpdateNotice.tsx）。服务器上的版本号是构建时定死的，测试里没法真部署一次，
// 所以把 /version 的回答换掉：比页面身上的新 → 冒出来；一样 → 不冒；更旧（旧实例还没下线）→ 也不冒。

const BASE = E2E_BASE;

async function open(page: import("@playwright/test").Page, server: (mine: number) => number) {
  await page.route("**/version", async (route) => {
    const real = (await (await route.fetch()).json()) as { v: string };
    await route.fulfill({ json: { v: String(server(Number(real.v))) } });
  });
  await page.goto(BASE + "/");
}

test("服务器上是新版本：底部冒出提醒，点刷新重新加载；点 ✕ 先不提", async ({ page }) => {
  await open(page, (mine) => mine + 1);
  const notice = page.getByRole("status").filter({ hasText: "有新版本" });
  await expect(notice).toBeVisible();

  await page.getByRole("button", { name: "先不刷新" }).click();
  await expect(notice).toBeHidden();

  // 刷新 = 整页重新加载（重新加载后 /version 还是被换成更新的那个，所以又冒出来）
  await page.reload();
  await expect(notice).toBeVisible();
  const reloaded = page.waitForEvent("load");
  await notice.getByRole("button", { name: "刷新", exact: true }).click();
  await reloaded;
});

test("版本一样或者服务器上的更旧：不提醒", async ({ page }) => {
  for (const server of [(m: number) => m, (m: number) => m - 1]) {
    const asked = page.waitForResponse("**/version");
    await open(page, server);
    await asked;
    await expect(page.getByText("有新版本")).toHaveCount(0);
    await page.unroute("**/version");
  }
});
