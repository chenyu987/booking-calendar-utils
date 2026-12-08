import { test, expect, type Page } from "@playwright/test";
import { E2E_BASE } from "./base";
import { orderDay } from "./seed";

// 后台在手机上（2026-11-11）。原来三栏横排：左边导航 + 右边「对外页面」把 400px 的屏吃光，
// 中间内容被挤成一个字一列，手指也拖不动那两根条。现在窄屏下导航是 ☰ 抽屉（右边那道 2026-12-01 整个去掉了）。
// 样式在 lib/adminMobile.ts。

const BASE = E2E_BASE;

async function goto(page: Page, path: string) {
  await page.context().addCookies([{ name: "admin_id", value: "admin-admin1", url: BASE }]);
  // 侧边栏故意拖得很宽：抽屉宽度要压得过 cookie 里这个内联宽度
  await page.context().addCookies([{ name: "admin_nav_width", value: "300", url: BASE }]);
  await page.goto(BASE + path);
}

/**
 * 手机测试建出来的单，测完切回电脑宽度在排期总览上删掉（手机版没有删单）。
 * **必须删**：假库整套 e2e 共用一份、不复原，这个文件排在 overview.spec 前面跑 ——
 * 留着的单子会把那边的复制粘贴、实时更新几条测试撞红（2026-12-01 main 上就这么红过）
 */
async function deleteOnDesktop(page: Page, customerName: string) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(BASE + "/admin/overview");
  await page.locator("body[data-overview-ready]").waitFor({ state: "attached" });
  await page.locator("a[data-order-id]").filter({ hasText: customerName }).first().click();
  const deleted = page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"]);
  await page.getByText("删除这单").click();
  await page.getByText("再点一下确认删除").click();
  await deleted;
  await page.goto(BASE + "/admin/overview");
  await page.locator("body[data-overview-ready]").waitFor({ state: "attached" });
  await expect(page.locator("a[data-order-id]").filter({ hasText: customerName })).toHaveCount(0);
}

test.describe("手机窄屏", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  for (const path of ["/admin/orders", "/admin/overview"]) {
    test(`${path}：内容占满宽度，导航收成抽屉，对外页面不占地方`, async ({ page }) => {
      await goto(page, path);
      const main = page.locator(".admin-main");
      await main.waitFor();
      const box = (await main.boundingBox())!;
      // 内容区的宽度就是整个屏宽（原来只剩二十来像素）
      expect(box.width).toBeGreaterThanOrEqual(388);
      await expect(page.locator(".admin-nav")).toBeHidden();
      for (const h of await page.locator(".band-days-handle").all()) await expect(h).toBeHidden();
      // 整页不横着滑：宽东西在内容区里自己滑
      const docWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(docWidth).toBeLessThanOrEqual(390);
    });
  }

  // 每个后台页：表格以外的东西（标题、表单、筛选）都得在屏宽以内，超出去的只许是包在
  // <MobileScroll> 里的宽表格、或者日历自己的滚动框 —— 那些在自己的框里横滑
  const PAGES = [
    "/admin/orders", "/admin/customers", "/admin/providers", "/admin/resources", "/admin/payments",
    "/admin/matches", "/admin/referrals", "/admin/chat-requests", "/admin/history",
  ];
  for (const path of PAGES) {
    test(`${path}：表格之外没有东西伸出屏幕`, async ({ page }) => {
      await goto(page, path);
      await page.locator(".admin-main").waitFor();
      const sticking = await page.locator(".admin-main").evaluate((main) => {
        const right = main.getBoundingClientRect().right + 1;
        const out: string[] = [];
        // 在自己的横滑框里的（MobileScroll、日历的滚动容器）不算：那是故意的
        const inOwnScroller = (el: Element) => {
          for (let a = el.parentElement; a && a !== main; a = a.parentElement) {
            const ox = getComputedStyle(a).overflowX;
            if (ox === "auto" || ox === "scroll" || ox === "hidden") return true;
          }
          return false;
        };
        for (const el of main.querySelectorAll("*")) {
          if (inOwnScroller(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.right > right) out.push(`${el.tagName} ${Math.round(r.right)} ${(el.textContent ?? "").trim().slice(0, 20)}`);
        }
        return out;
      });
      expect(sticking).toEqual([]);
    });
  }

  test("Order 表格不被挤扁：在自己的框里保持宽度、能横滑", async ({ page }) => {
    await goto(page, "/admin/orders");
    const inner = page.locator(".m-scroll-inner").first();
    await inner.waitFor();
    expect((await inner.boundingBox())!.width).toBeGreaterThanOrEqual(900);
    const scrolls = await page.locator(".m-scroll").first().evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(scrolls).toBe(true);
  });

  // 排期总览手机版（MobileOverview.tsx，2026-12-01）：不画日历，换成「日期条 + 当天单子列表 + 底部详情」
  test("排期总览：手机上是按天列表，不是日历；点日期换天", async ({ page }) => {
    await goto(page, "/admin/overview");
    const view = page.locator("[data-mobile-overview]");
    await view.waitFor();
    await expect(page.locator(".cal-scroll")).toHaveCount(0);
    // 主角那单（laura kim，两天）开始那天
    await page.locator(`[data-m-day="${orderDay(3)}"]`).click();
    const card = page.locator('[data-m-order="ord-main"]');
    await expect(card).toBeVisible();
    await expect(card).toContainText("laura kim");
    await expect(card).toContainText("locbl");
    await expect(card).toContainText("第1/2天");
    // 只配了女资源：进度显示缺的
    await expect(card).toContainText("男0/1 女1/1");
    // 地址栏跟着记住这天，刷新还是它
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(3)}`));
    await page.reload();
    await expect(page.locator('[data-m-order="ord-main"]')).toBeVisible();
    // 别的日子的单不在这儿
    await expect(page.locator('[data-m-order="ord-short"]')).toHaveCount(0);
    // 卡片铺满宽度，整页不横滑
    expect((await page.locator('[data-m-order="ord-main"]').boundingBox())!.width).toBeGreaterThan(340);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  // 选中的那天是实底橘黄（--day-pick），不是原来的黑 / 灰（2026-12-04 用户要的）
  test("排期总览手机版：选中的日子是橘黄实底", async ({ page }) => {
    await goto(page, "/admin/overview");
    await page.locator("[data-mobile-overview]").waitFor();
    const pill = page.locator(`[data-m-day="${orderDay(3)}"]`);
    await pill.click();
    const [bg, want] = await pill.evaluate((el) => {
      const probe = document.createElement("div");
      probe.style.background = "var(--day-pick)";
      document.body.appendChild(probe);
      const w = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return [getComputedStyle(el).backgroundColor, w];
    });
    expect(want).not.toBe("rgba(0, 0, 0, 0)");
    expect(bg).toBe(want);
    // 强调色每天换一套（<html data-accent>，2026-12-05）：脚本挂上了，换一套选中那天跟着变色
    const accent = await page.locator("html").getAttribute("data-accent");
    expect(accent).toMatch(/^\d+$/);
    await page.evaluate((a) => document.documentElement.setAttribute("data-accent", Number(a) === 0 ? "1" : "0"), accent);
    expect(await pill.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(bg);
  });

  // 从 iPhone 主屏幕打开（navigator.standalone）：iOS 26 在状态栏下面盖一段模糊，标题要让开它。
  // 这里 display-mode 媒体查询不命中，专门盯「只靠 navigator.standalone 也认得出来」那条路
  test("排期总览：从主屏幕打开时标题往下让开顶上那段模糊", async ({ page }) => {
    await goto(page, "/admin/overview");
    const h1 = page.locator(".admin-main h1").first();
    await h1.waitFor();
    const before = (await h1.boundingBox())!.y;
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { get: () => true }));
    await page.reload();
    await expect(page.locator("html[data-standalone]")).toHaveCount(1);
    await h1.waitFor();
    expect((await h1.boundingBox())!.y - before).toBeGreaterThanOrEqual(14);
    // 滚动时顶上不留一条钉住的空白（2026-12-05 用户嫌太大）
    expect(await page.evaluate(() => getComputedStyle(document.body, "::before").content)).toBe("none");
    // 单子少、一屏放得下的时候页面滑不动：不能往上推一截停在模糊里（2026-12-05 用户截图，原来多出 STANDALONE_TOP 那一截）
    await page.goto(`/admin/overview?day=${orderDay(3)}`);
    await page.locator('[data-m-order="ord-main"]').waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  });

  // 左右滑切日期（2026-12-04）：左滑后一天、右滑前一天；竖着滚列表不能误触。
  // 走 CDP 的真触摸事件（Input.dispatchTouchEvent），跟手机上手指一样一路 touchstart → touchmove → touchend
  test("排期总览手机版：左右滑切前后一天（单子下面的空白处也行），竖着滑 / 日期条上 / 面板开着不换天", async ({ page }) => {
    await goto(page, `/admin/overview?day=${orderDay(3)}`);
    const list = page.locator("[data-m-swipe-zone]");
    await list.waitFor();
    const cdp = await page.context().newCDPSession(page);
    async function drag(x0: number, y0: number, x1: number, y1: number) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0 }] });
      for (let i = 1; i <= 8; i++) {
        const x = x0 + ((x1 - x0) * i) / 8;
        const y = y0 + ((y1 - y0) * i) / 8;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    const box = (await list.boundingBox())!;
    const y = box.y + 60;
    const selected = page.locator(`[data-m-day="${orderDay(3)}"]`);
    await expect(page.locator('[data-m-order="ord-main"]')).toBeVisible();

    // 竖着滑（斜着带 70px 横向，过了 50px 的线，但远不如竖向多）：日子不变
    await drag(140, y + 160, 210, y);
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(3)}`));
    // 横着挪得太少（30px）：也不变
    await drag(250, y, 220, y);
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(3)}`));

    // 往左滑：后一天。主角那单（两天）第二天还在
    await drag(300, y, 120, y + 8);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(4)}`));
    await expect(page.locator('[data-m-order="ord-main"]')).toContainText("第2/2天");
    // 往右滑：回到前一天
    await drag(100, y, 300, y - 6);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(3)}`));
    await expect(page.locator('[data-m-order="ord-main"]')).toContainText("第1/2天");
    await expect(selected).toBeVisible();
    // 拖完不留内联 transform（命令式改的要撤）
    await page.waitForTimeout(400);
    expect(await page.locator("[data-m-swipe]").evaluate((el) => (el as HTMLElement).style.transform)).toBe("");

    // 单子下面空着的地方也能滑（2026-12-04 用户要的：原来只认单子那一块）。这天单子少，屏幕底下是空白
    const lastCard = (await page.locator("[data-m-order]").last().boundingBox())!;
    const emptyY = 760;
    expect(lastCard.y + lastCard.height).toBeLessThan(emptyY - 40);
    await drag(280, emptyY, 80, emptyY);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(4)}`));
    await page.waitForTimeout(300);
    await drag(80, emptyY, 280, emptyY);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(3)}`));
    await page.waitForTimeout(300);

    // 日期条上横滑是滚日期条，不换天
    const strip = (await page.locator(".m-day-strip").boundingBox())!;
    await drag(300, strip.y + strip.height / 2, 100, strip.y + strip.height / 2);
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(3)}`));

    // 详情面板开着的时候滑，不换天
    await page.locator('[data-m-order="ord-main"]').click();
    await page.waitForTimeout(300);
    await drag(300, emptyY, 100, emptyY);
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(3)}`));
  });

  // 当天小结的去年同期（跟电脑版浮层同一份 ./lastYear.ts）：收着不显示、也不去拿；展开了才拿、才显示
  test("排期总览手机版：小结展开了才有去年同期，收着不去拿", async ({ page }) => {
    let asked = 0;
    await page.route("**/admin/overview/last-year?**", async (route) => {
      asked += 1;
      const d = orderDay(3);
      const back = new Date(`${d}T00:00:00Z`);
      back.setUTCDate(back.getUTCDate() - 364);
      const ly = back.toISOString().slice(0, 10);
      await route.fulfill({
        json: { orders: [{ demand_days: [ly], amount: 100000, status: "created", male_count: 1, female_count: 0, location: null, admin_id: null }] },
      });
    });
    // 小结收着（这台手机记在 localStorage）
    await page.addInitScript(() => localStorage.setItem("m_day_summary_open", "0"));
    await goto(page, `/admin/overview?day=${orderDay(3)}`);
    const sum = page.locator("[data-m-day-summary]");
    await sum.waitFor();
    await expect(sum.locator("[data-last-year]").first()).toBeHidden();
    expect(asked).toBe(0);
    await sum.locator("summary").click();
    // 标题第二行：单数、「·」、金额各占一格（跟上面今年那行对齐），所以分开找
    await expect(sum.locator("summary [data-last-year]").filter({ hasText: "1 单" })).toBeVisible();
    // 手机上不带千位逗号（2026-12-05）
    await expect(sum.locator("summary [data-last-year]").filter({ hasText: "$100000" })).toBeVisible();
    await expect(sum.locator('[data-delta="down"]').first()).toBeVisible();
    expect(asked).toBe(1);
  });

  // 详情面板按住往下滑收起（2026-12-05 用户要的，像 iPhone 自带的面板）；拖一点点松手弹回原位、不留 transform
  test("排期总览：详情面板往下滑收起，拖一点点弹回", async ({ page }) => {
    await goto(page, `/admin/overview?day=${orderDay(3)}`);
    await page.locator('[data-m-order="ord-main"]').click();
    const sheet = page.locator('[data-m-sheet="ord-main"]');
    const panel = sheet.locator("[data-m-sheet-panel]");
    await expect(panel).toBeVisible();
    await page.waitForTimeout(300);
    const cdp = await page.context().newCDPSession(page);
    async function drag(x: number, y0: number, y1: number) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: y0 }] });
      for (let i = 1; i <= 10; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / 10 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    const top = (await panel.boundingBox())!.y;
    // 只拖 20px、慢慢拖完停住：弹回去，面板还在
    await drag(200, top + 12, top + 32);
    await page.waitForTimeout(150);
    await page.waitForTimeout(400);
    await expect(sheet).toBeVisible();
    expect(await panel.evaluate((el) => (el as HTMLElement).style.transform)).toBe("");
    // 拖 70px 就收起（2026-12-05 用户嫌原来要拖太远）
    await drag(200, top + 12, top + 82);
    await expect(sheet).toHaveCount(0);
  });

  // 长按弹出的客人历史：手指还按着，面板冒到手指底下，iOS 会接着选中那里的字、一挪就全选（2026-12-08 截图）。
  // 面板整层不许选字、不弹系统菜单，弹出时已有的选区清掉
  test("排期总览：长按弹出的客人历史里不能选字，弹出时清掉已有选区", async ({ page }) => {
    await goto(page, `/admin/overview?day=${orderDay(3)}`);
    const card = page.locator('[data-m-order="ord-main"]');
    await card.waitFor();
    // 先在页面上造一段选区，模拟 iOS 按住期间已经开始选字
    await page.evaluate(() => {
      const r = document.createRange();
      r.selectNodeContents(document.body);
      window.getSelection()!.addRange(r);
    });
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    const sheet = page.locator('[data-m-history="ord-main"]');
    await expect(sheet).toBeVisible();
    await page.mouse.up();
    expect(await page.evaluate(() => window.getSelection()!.toString())).toBe("");
    const css = await sheet.locator("[data-m-sheet-panel]").evaluate((el) => {
      const s = getComputedStyle(el);
      return { select: s.userSelect || (s as any).webkitUserSelect, callout: (s as any).webkitTouchCallout ?? "none" };
    });
    expect(css.select).toBe("none");
    // 松手补的 click 被吞掉：历史底下没再叠一个详情
    await expect(page.locator("[data-m-sheet]")).toHaveCount(0);
    // 面板开着时底下那页也不许选（按在遮罩上 iOS 会去选底下整页，2026-12-08 第二轮截图）
    expect(await card.evaluate((el) => getComputedStyle(el.parentElement!).userSelect)).toBe("none");
    // 漏网的选区（比如 iOS 全选）当场被清掉
    await page.evaluate(() => {
      const r = document.createRange();
      r.selectNodeContents(document.body);
      window.getSelection()!.addRange(r);
    });
    await expect.poll(() => page.evaluate(() => window.getSelection()!.toString())).toBe("");
    // 关掉面板：全局那条规则撤掉，页面恢复原样
    await page.mouse.click(200, 40);
    await expect(sheet).toHaveCount(0);
    await expect(page.locator("#m-no-select")).toHaveCount(0);
  });

  test("排期总览：点单子弹出详情，有已配的资源和能配的候选；点遮罩关掉", async ({ page }) => {
    await goto(page, `/admin/overview?day=${orderDay(3)}`);
    await page.locator('[data-m-order="ord-main"]').click();
    const sheet = page.locator('[data-m-sheet="ord-main"]');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[data-m-assigned="sara lee"]')).toBeVisible();
    // 缺一张男资源：jordan 是候选；女资源配齐了，女资源不该出现
    await expect(sheet.locator('[data-m-candidate="jordan doe"]')).toBeVisible();
    await expect(sheet.locator('[data-m-candidate="sara lee"]')).toHaveCount(0);
    // 名字前面不放 ♂♀（2026-12-03 用户说丑，看名字就知道）
    await expect(sheet).not.toContainText(/[♂♀]/);
    // 跟电脑版资源清单一样：名字旁边是生日，底下一行是这个资源去过哪些地点（jordan 之前那单去的 locbn）
    const jordan = sheet.locator('[data-m-candidate="jordan doe"]');
    await expect(jordan).toContainText("1995-10-10");
    await expect(jordan.locator("[data-m-trace]")).toContainText("locbn");
    // zolan 只在后面排过，sara 已经配上了：已配的那张也带踪迹
    await expect(sheet.locator('[data-m-assigned="sara lee"] [data-m-trace]')).toContainText("locbl");
    // 点照片是放大看，不配（候选整行是「配上」，点照片不能顺手配了）
    await sheet.locator('[data-m-candidate="jordan doe"] img').click();
    const big = page.getByRole("img", { name: "jordan doe 的照片" }).last();
    await expect(big).toBeVisible();
    expect((await big.boundingBox())!.width).toBeGreaterThan(250);
    await big.click();
    await expect(sheet.locator('[data-m-candidate="jordan doe"]')).toBeVisible();
    await expect(sheet.locator('[data-m-assigned="jordan doe"]')).toHaveCount(0);
    // 底下那页不跟着滚，关掉还原
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("hidden");
    await page.mouse.click(195, 30);
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
  });

  test("排期总览：长按弹出历史后手指没松、接着横着挪 —— 不换天，底下的列表也不跟着动", async ({ page }) => {
    // 2026-12-08 用户截到过：历史面板开着，底下却换成了后一天的单子、而且画到了面板上面。
    // 长按那一下的 touchstart 是在面板弹出来**之前**，左右滑换天的手势已经记下了起点，
    // 面板弹出来以后手指再一挪，它照样当成横滑：列表跟着手指平移、松手换天
    await goto(page, `/admin/overview?day=${orderDay(3)}`);
    const card = page.locator('[data-m-order="ord-main"]');
    const box = (await card.boundingBox())!;
    const x0 = box.x + box.width / 2;
    const y0 = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0 }] });
    await expect(page.locator('[data-m-history="ord-main"]')).toBeVisible();
    for (let i = 1; i <= 8; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 - 25 * i, y: y0 + 2 }] });
    }
    expect(await page.locator("[data-m-swipe]").evaluate((el) => (el as HTMLElement).style.transform)).toBe("");
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(3)}`));
    // 面板开着的时候在面板里横滑，也不换天
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 300, y: 700 }] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 300 - 25 * i, y: 702 }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(3)}`));
    await expect(page.locator('[data-m-history="ord-main"]')).toBeVisible();
  });

  test("排期总览：手机上建单 → 自动打开它 → 分配 → 改状态和金额保存", async ({ page }) => {
    const d = orderDay(16);
    await goto(page, `/admin/overview?day=${d}`);
    await page.locator("[data-m-new-btn]").click();
    const form = page.locator("[data-m-new]");
    await form.locator('input[name="customer_name"]').fill("手机新客");
    // 地点名：打几个字，框下面出候选，点一个就填进去、候选收起
    await form.locator('input[name="location"]').fill("peri");
    await form.locator('[data-m-location-hit="locbl"]').click();
    await expect(form.locator('input[name="location"]')).toHaveValue("locbl");
    await expect(form.locator("[data-m-location-hits]")).toHaveCount(0);
    // 日期：点框弹月历，点哪天就是哪天、月历当场收起（不用再点「完成」）
    await pickDate(page, form.getByLabel("开始"), d);
    await expect(page.locator("[data-m-datalphaker]")).toHaveCount(0);
    await pickDate(page, form.getByLabel("结束"), d);
    await form.locator('input[name="male"]').fill("1");
    await form.locator('input[name="amount"]').fill("90");
    await form.getByRole("button", { name: "创建" }).click();
    await expect(form).toHaveCount(0);

    // 建完直接打开这一单的详情，接着分配
    const sheet = page.locator("[data-m-sheet]");
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText("手机新客");
    // 点整行就配上
    await sheet.locator('[data-m-candidate="zolan"]').click();
    await expect(sheet.locator('[data-m-assigned="zolan"]')).toBeVisible();
    await expect(sheet).toContainText("✓ 已配齐");

    await sheet.getByLabel("状态").selectOption("pendingPayment");
    await sheet.locator('input[inputmode="decimal"]').fill("99");
    await sheet.getByRole("button", { name: "保存" }).click();
    // 存上了面板自己关掉、回到列表（2026-12-03 起）
    await expect(sheet).toHaveCount(0);
    // 列表上的资源片是新值（只拉这一单合进来，不整页刷新）
    const card = page.locator("[data-m-order]").filter({ hasText: "手机新客" });
    await expect(card).toContainText("$99");
    await expect(card).toContainText("待付款");
    await expect(card).toContainText("zolan");

    // 改日期（1 天 → 2 天）、改人数（1 男 → 2 男）：没手改总价，总价跟着算 $99 × 2 天 × 2 人 = $396
    await card.click();
    const sheet2 = page.locator("[data-m-sheet]");
    await pickDate(page, sheet2.getByLabel("结束"), orderDay(17));
    await sheet2.getByLabel("男", { exact: true }).fill("2");
    await sheet2.getByRole("button", { name: "保存" }).click();
    await expect(sheet2).toHaveCount(0);
    await expect(card).toContainText("男1/2");
    await expect(card).toContainText("第1/2天");
    await expect(card).toContainText("$396");

    // 谁的单：建单时记的是当前身份 Admin1，改成 admin2，存完再打开还是 admin2
    await card.click();
    const sheet3 = page.locator("[data-m-sheet]");
    await expect(sheet3.getByLabel("谁的单")).toHaveValue("admin-admin1");
    await sheet3.getByLabel("谁的单").selectOption("admin-admin2");
    await sheet3.getByRole("button", { name: "保存" }).click();
    await expect(sheet3).toHaveCount(0);
    await card.click();
    const sheet4 = page.locator("[data-m-sheet]");
    await expect(sheet4.getByLabel("谁的单")).toHaveValue("admin-admin2");

    // 撤掉：点一下变「确认撤掉」，再点才撤，**不弹原生确认框**（Claude 自带的浏览器会把它当「取消」，
    // 2026-12-01 用户在那儿点了没反应）。撤完界面当场少一张
    let dialogs = 0;
    page.on("dialog", (dl) => (dialogs++, dl.dismiss()));
    await sheet4.getByRole("button", { name: "撤掉 zolan" }).click();
    await expect(sheet4.locator('[data-m-assigned="zolan"]')).toBeVisible();
    await sheet4.getByRole("button", { name: "确认撤掉 zolan" }).click();
    await expect(sheet4.locator('[data-m-assigned="zolan"]')).toHaveCount(0);
    expect(dialogs).toBe(0);

    await deleteOnDesktop(page, "手机新客");
  });

  // 2026-12-01 抓到：建单时 0 人 → 总价空；详情里改成 1 男，总价还是空（服务端拿「空」去按比例算）。
  // 现在详情里当场按默认单价算出来：locbl 是 Alpha，假库里 Alpha 每人每天 $40 × 1 天 × 1 人
  test("排期总览：0 人建的单，详情里填上人数，总价当场算出来", async ({ page }) => {
    const d = orderDay(18);
    await goto(page, `/admin/overview?day=${d}`);
    await page.locator("[data-m-new-btn]").click();
    const form = page.locator("[data-m-new]");
    await form.locator('input[name="customer_name"]').fill("手机零人");
    await form.locator('input[name="location"]').fill("locbl");
    await pickDate(page, form.getByLabel("开始"), d);
    await pickDate(page, form.getByLabel("结束"), d);
    await form.getByRole("button", { name: "创建" }).click();

    const sheet = page.locator("[data-m-sheet]");
    await expect(sheet).toContainText("手机零人");
    await expect(sheet.getByLabel("总价")).toHaveValue("");
    await sheet.getByLabel("男", { exact: true }).fill("1");
    await expect(sheet.getByLabel("总价")).toHaveValue("40");
    await sheet.getByRole("button", { name: "保存" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator("[data-m-order]").filter({ hasText: "手机零人" })).toContainText("$40");

    // 手机上删单（2026-12-05）：详情最底下「删除这单」，点一下只是变红等确认，再点才删
    await page.locator("[data-m-order]").filter({ hasText: "手机零人" }).click();
    const del = page.locator("[data-m-sheet] [data-m-delete]");
    await del.click();
    await expect(del).toHaveText("再点一下确认删除");
    await expect(page.locator("[data-m-order]").filter({ hasText: "手机零人" })).toHaveCount(1);
    await del.click();
    await expect(page.locator("[data-m-sheet]")).toHaveCount(0);
    await expect(page.locator("[data-m-order]").filter({ hasText: "手机零人" })).toHaveCount(0);
    // 真删了：刷新也没有
    await page.reload();
    await page.locator("[data-mobile-overview]").waitFor();
    await expect(page.locator("[data-m-order]").filter({ hasText: "手机零人" })).toHaveCount(0);
  });

  for (const path of ["/admin/matches", "/admin/referrals"]) {
    test(`${path}：日历有缩放，选 50% 日历就缩一半`, async ({ page }) => {
      await goto(page, path);
      const sel = page.locator("select:has(option[value='50'])");
      await expect(sel).toHaveCount(1);
      const zoomed = page.locator("[style*='zoom']").first();
      const before = (await zoomed.boundingBox())!.height;
      await sel.selectOption("50");
      // 不一定正好一半（有最小高度、换行），明显变矮就算
      await expect.poll(async () => (await zoomed.boundingBox())!.height).toBeLessThan(before * 0.7);
    });
  }

  // 从屏幕最左边往右滑拉出导航、往左滑推回去（2026-12-05 用户要的，照手机版 Claude）；排期总览上这一下不能顺带切了日子
  test("从最左边往右滑拉出导航，往左滑推回去，不切日子", async ({ page }) => {
    await goto(page, `/admin/overview?day=${orderDay(3)}`);
    await page.locator("[data-mobile-overview]").waitFor();
    await page.waitForTimeout(300);
    const nav = page.locator(".admin-nav");
    const cdp = await page.context().newCDPSession(page);
    async function drag(x0: number, x1: number, y: number) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y }] });
      for (let i = 1; i <= 10; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + ((x1 - x0) * i) / 10, y }] });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await expect(nav).toBeHidden();
    await drag(6, 260, 500);
    await expect(nav).toHaveAttribute("data-open");
    await expect.poll(async () => Math.round((await nav.boundingBox())!.x)).toBe(0);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(3)}`));
    // 不留内联 transform
    expect(await nav.evaluate((el) => (el as HTMLElement).style.transform)).toBe("");
    await drag(340, 40, 500);
    await expect(nav).not.toHaveAttribute("data-open");
    await expect(nav).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(3)}`));
    // 不从最左边开始的右滑还是切到前一天，不拉抽屉
    await drag(100, 300, 500);
    await expect(page).toHaveURL(new RegExp(`day=${orderDay(2)}`));
    await expect(nav).toBeHidden();
  });

  // 标题左边那个开抽屉的 logo 去掉了（2026-12-05 用户要的），只剩从最左边往右滑
  test("标题左边没有 logo 按钮；左滑拉出导航（占屏幕一部分），点链接换页后自己收起，点右边压暗的页面也能收，没有 ✕", async ({ page }) => {
    await goto(page, "/admin/orders");
    const nav = page.locator(".admin-nav");
    await expect(page.getByRole("button", { name: "打开导航" })).toHaveCount(0);
    const cdp = await page.context().newCDPSession(page);
    async function edgeOpen() {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 6, y: 500 }] });
      for (let i = 1; i <= 10; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 6 + 25 * i, y: 500 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(nav).toBeVisible();
    }
    // 标题贴左边，不再给 logo 让位
    expect((await page.locator(".admin-main h1").first().boundingBox())!.x).toBeLessThan(30);
    await edgeOpen();
    // 滑出来有 0.2s 动画，等它停在屏幕左边
    await expect.poll(async () => Math.round((await nav.boundingBox())!.x)).toBe(0);
    // 跟着内容宽，右边露出一大块页面（2026-12-04 用户定的：铺满整屏不好看、78% 空白太多）
    const w = Math.round((await nav.boundingBox())!.width);
    expect(w).toBeGreaterThan(150);
    expect(w).toBeLessThan(page.viewportSize()!.width * 0.65);

    await nav.getByRole("link", { name: "Customer" }).click();
    await page.waitForURL(/\/admin\/customers/);
    await expect(nav).toBeHidden();

    await edgeOpen();
    // 点右边压暗的那块收起
    await page.mouse.click(page.viewportSize()!.width - 20, 400);
    await expect(nav).toBeHidden();

    // ✕ 去掉了（2026-12-05 用户要的：往左滑或点外面收）
    await edgeOpen();
    await expect(page.getByRole("button", { name: "关闭导航" })).toHaveCount(0);
  });
});

test("桌面宽屏：没有顶栏，导航在左边，右边不再有「对外页面」帘子（2026-12-01 去掉了，从首页进）", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await goto(page, "/admin/orders");
  await page.locator(".admin-main").waitFor();
  await expect(page.locator(".admin-topbar")).toBeHidden();
  const nav = (await page.locator(".admin-nav").boundingBox())!;
  expect(nav.x).toBe(0);
  expect(nav.width).toBe(300);
  await expect(page.getByText("我要租借")).toHaveCount(0);
  // 内容区一直铺到右边（原来右边让给帘子 230 多像素）
  const main = (await page.locator(".admin-main").boundingBox())!;
  expect(main.x + main.width).toBeGreaterThan(1560);
});

// 手机横过来比 768 宽（iPhone Pro Max 横屏约 930），排期总览也还是手机版，不跳成日历（2026-12-01 用户定的）
test.describe("手机横屏", () => {
  test.use({
    viewport: { width: 932, height: 430 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    hasTouch: true,
  });
  test("排期总览：横屏照样是手机版", async ({ page }) => {
    await goto(page, "/admin/overview");
    await page.locator("[data-mobile-overview]").waitFor();
    await expect(page.locator(".cal-scroll")).toHaveCount(0);
  });
});

test("电脑上窗口比 768 宽：排期总览还是日历", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await goto(page, "/admin/overview");
  await page.locator(".cal-scroll").waitFor();
  await expect(page.locator("[data-mobile-overview]")).toHaveCount(0);
});

// 手机上的月历（MobileDateInput）：点框 → 翻到那个月 → 点那天
async function pickDate(page: import("@playwright/test").Page, field: import("@playwright/test").Locator, iso: string) {
  await field.click();
  const picker = page.locator("[data-m-datalphaker]");
  for (let i = 0; i < 24 && (await picker.locator(`[data-m-day="${iso}"]`).count()) === 0; i++) {
    const shown = await picker.getByRole("dialog").getAttribute("data-ym");
    await picker.getByRole("button", { name: shown && shown < iso.slice(0, 7) ? "下个月" : "上个月" }).click();
  }
  await picker.locator(`[data-m-day="${iso}"]`).click();
  await expect(picker).toHaveCount(0);
}
