import { test, expect, type Page } from "@playwright/test";
import { E2E_BASE } from "./base";
import { sameDayLastYear } from "../../lib/daySummary";
import sharp from "sharp";

// 排期总览的浏览器测试。
//
// 这一份里的每一条，都对应一个**真出过、而且反复出过**的 bug。写下来是因为
// 这类问题靠眼睛验了三四轮，每轮都以为好了、下一轮又被发现。
//
// 数据是内存假库喂的固定种子（tests/e2e/seed.ts），不连真库。

/** 主角那一单：三行都满（姓名·地点·备注 / 两个资源 / 男女进度·金额） */
const MAIN = "ord-main";
const SHORT_NAME = "ord-short";
/** 第三单：用来验「普通点击 = 重新开始」 */
const THIRD = "ord-earlier";

const overview = (qs = "") => `/admin/overview${qs}`;

/**
 * 「当前身份」存在 cookie 里（lib/admins.ts 的 ADMIN_COOKIE）。没选身份时建单是灰的，
 * 所以默认带上 Admin1 —— 别的测试要验的不是这个。传 null = 模拟一台还没选过的电脑
 */
/**
 * 点一下真空白处（退出分配态 / 取消多选）：标题那一行的最左边。不能点标题正中 ——
 * 浮动条、多选操作条是 fixed 居中贴顶的，条一变宽（比如多了「付款信息」按钮）就压在标题上
 */
async function clickBlank(page: Page) {
  const box = (await page.getByRole("heading", { name: "排期总览" }).boundingBox())!;
  const [x, y] = [box.x + 2, box.y + box.height / 2];
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName ?? "?", [x, y] as [number, number]);
  expect(hit, "挑的这个点不是空白，被别的东西挡住了").toBe("H1");
  await page.mouse.click(x, y);
}

async function gotoOverview(page: Page, qs = "", admin: string | null = "admin-admin1") {
  if (admin) {
    await page.context().addCookies([{ name: "admin_id", value: admin, url: E2E_BASE }]);
  }
  await page.goto(overview(qs));
  await page.locator("[data-order-id]").first().waitFor();
  // 等到页面能点（InstantAssign 挂上了）：之前点色块是浏览器原生的整页跳转，测的不是分配态那套。
  // CI 机器慢，不等这一下就会点在 hydration 之前（降速 6 倍跑抓到的）
  await page.locator("body[data-overview-ready]").waitFor({ state: "attached" });
}

/**
 * 排期总览自己的整页数据请求（整页刷新 / 跳转）。**不算预取**：侧边栏「排期总览」这些链接 Next 会在空闲时自己预取，
 * 带 next-router-prefetch 头，跟「存完 / 切完筛选整页重画」无关（CI 机器上时机不一样，本地碰不到、CI 上抓到过）
 */
function isPageDataRequest(r: import("@playwright/test").Request) {
  const h = r.headers();
  return Boolean(h["rsc"] || r.url().includes("_rsc=")) && !h["next-router-prefetch"] && r.url().includes("/admin/overview");
}

/**
 * 量一个色块里几个「锚点」的横坐标。
 * 锚点挑的是两个状态里都以同样形态出现的东西：♀、女、$、以及可编辑的三个字段。
 * 字符锚点按**字符偏移**单独框出来量 —— 普通态「♂张三 ♀李四」是一整个文字节点，
 * 直接量整节点得到的是整串的左边缘，永远看不出 ♀ 挪了没有。
 */
async function anchors(page: Page, orderId: string) {
  return page.evaluate((id) => {
    // 分配态时量**看得见的那一块**（编辑框所在的那个色块）。普通态那段这时候藏在底下、
    // 不放内容，按 id 取第一个会量到它，一个锚点都量不到
    const block =
      document.querySelector(`[data-assign-editor="${id}"]`)?.parentElement?.closest(`[data-order-id="${id}"]`) ??
      document.querySelector(`[data-order-id="${id}"]`);
    if (!block) throw new Error(`找不到色块 ${id}`);
    // 记宽度是为了认出「这个锚点这会儿根本没渲染」：色块窄到 180px 以下时
    // $ 会被容器查询藏掉（两个状态都藏），藏起来的元素 Range 量出来是 0×0 在原点。
    // 不排掉的话，一个状态量到真坐标、另一个量到 0，diff 就是整个 blockX 那么大
    // y 也记：只比 x 的时候「进编辑第二行往下掉半像素」溜过去了两回（2026-12-09 又出了一次，
    // 第一行里的状态下拉框比一行字高、把第一行撑高了）
    const out: Record<string, { x: number; y: number; w: number }> = {};
    const put = (k: string, r: DOMRect) => {
      if (!(k in out)) out[k] = { x: +r.x.toFixed(2), y: +r.y.toFixed(2), w: +r.width.toFixed(1) };
    };
    // 「♀」这个锚点没了 —— 物主名字前面的性别符号去掉了（看名字就知道男女，
    // 那两个符号在一行里挺占地方）。那一段改用 [data-card] 钉住，见下面
    const CHARS = ["女", "$", "·"];
    const walk = (el: Element) => {
      for (const c of Array.from(el.childNodes)) {
        if (c.nodeType === 3 && c.textContent?.trim()) {
          for (const ch of CHARS) {
            const i = c.textContent.indexOf(ch);
            if (i < 0) continue;
            const rg = document.createRange();
            rg.setStart(c, i);
            rg.setEnd(c, i + ch.length);
            put(ch, rg.getBoundingClientRect());
          }
        } else if (c.nodeType === 1) {
          const e = c as HTMLElement;
          if (e.tagName === "INPUT" && (e as HTMLInputElement).type !== "hidden") {
            const map: Record<string, string> = {
              customer_name: "姓名",
              location: "地点",
              amount: "金额",
            };
            const key = map[(e as HTMLInputElement).name];
            if (key) put(key, e.getBoundingClientRect());
          } else if (e.tagName !== "DATALIST" && e.tagName !== "SELECT") {
            walk(e);
          }
        }
      }
    };
    walk(block);
    // 物主名字那一段：两个状态都给第一个资源打了 data-card，量它的左边缘。
    // 不量整行容器 —— 容器是靠右锚的，右边缘天然对齐，量不出里面有没有错位
    const firstCard = block.querySelector("[data-card]");
    if (firstCard) put("资源", firstCard.getBoundingClientRect());
    const cs = getComputedStyle(block);
    return {
      anchors: out,
      blockX: +block.getBoundingClientRect().x.toFixed(1),
      blockY: +block.getBoundingClientRect().y.toFixed(2),
      box: { padding: cs.padding, fontSize: cs.fontSize, lineHeight: cs.lineHeight },
    };
  }, orderId);
}

/**
 * 「男…女…」那一段文字的竖直重心（相对色块上边，CSS 像素）。按像素算：分配态里数字是输入框的值，
 * Range 量不到，只能看画出来的样子。
 *
 * 截图区域**只在普通态里定一次**（从「男」字左边到「女」字右边再往右几个字，上下各留半行），
 * 分配态按同样的相对位置截 —— 要是每个状态各自按字的位置定区域，字往下挪区域也跟着挪，就量不出来了
 */
type InkRegion = { dx: number; dy: number; w: number; h: number };
async function row2InkCentroid(page: Page, orderId: string, dpr: number, region?: InkRegion) {
  const geo = await page.evaluate((id) => {
    const block = (document.querySelector(`[data-assign-editor="${id}"]`)?.parentElement?.closest(`[data-order-id="${id}"]`) ??
      document.querySelector(`[data-order-id="${id}"]`))!;
    const b = block.getBoundingClientRect();
    // 只认**画出来了**的字：色块里还藏着给读屏用的整句说明（「1男1女 · 3天」），量出来是 0×0
    const glyph = (ch: string, sameLineAs?: DOMRect) => {
      const tw = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      let n: Node | null;
      while ((n = tw.nextNode())) {
        const t = n.textContent!;
        for (let i = t.indexOf(ch); i >= 0; i = t.indexOf(ch, i + 1)) {
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + 1);
          const g = r.getBoundingClientRect();
          if (g.width === 0 || g.height === 0) continue;
          if (sameLineAs && Math.abs(g.y - sameLineAs.y) > 2) continue;
          return g;
        }
      }
      throw new Error(`色块 ${id} 里没有画出来的「${ch}」`);
    };
    const m = glyph("男"), f = glyph("女", m);
    return {
      bx: b.x, by: b.y,
      region: { dx: m.x - b.x, dy: m.y - b.y - m.height * 0.4, w: f.right - m.x + f.width * 2.5, h: m.height * 1.8 },
    };
  }, orderId);
  const r = region ?? geo.region;
  const clip = { x: geo.bx + r.dx, y: geo.by + r.dy, width: r.w, height: r.h };
  if (!(clip.width > 0 && clip.height > 0)) throw new Error(`色块 ${orderId}：截图区域是空的 ${JSON.stringify(clip)}`);
  const png = await page.screenshot({ clip });
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  // 背景色：区域最上面一行里出现最多的那个颜色（上面留了半行空白）
  const count = new Map<string, number>();
  for (let x = 0; x < info.width; x++) {
    const i = x * 3;
    const k = `${data[i]},${data[i + 1]},${data[i + 2]}`;
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  const bg = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0].split(",").map(Number);
  let w = 0, wy = 0;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * 3;
      const d = Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]);
      if (d > 60) { w += d; wy += d * y; }
    }
  if (w === 0) throw new Error(`色块 ${orderId}：截出来的那块里没有字，区域定错了`);
  return { y: wy / w / dpr + r.dy, region: r };
}

test.describe("进出分配态：几何不许变", () => {
  // 这一组盯的是「一进编辑所有东西错开几像素」。修过四轮：外层盒模型两份、
  // 地点字号 12→11、撤销叉占位、人数框宽度、min-width 把短名字撑开。
  for (const [name, orderId] of [
    ["三行都满的单子", MAIN],
    ["短名字的单子（min-width 撑开过这一个）", SHORT_NAME],
  ] as const) {
    test(`${name}：每个锚点两态坐标一致`, async ({ page }) => {
      await gotoOverview(page);
      const before = await anchors(page, orderId);

      await page.locator(`a[data-order-id="${orderId}"]`).first().click();
      await page.locator(`[data-order-id="${orderId}"] input[name="customer_name"]`).waitFor();
      const after = await anchors(page, orderId);

      // 外层盒模型必须一模一样 —— 内边距/字号/行高不同的话，里面怎么调都白搭
      expect(after.box).toEqual(before.box);

      const compared: string[] = [];
      for (const key of Object.keys(before.anchors)) {
        if (!(key in after.anchors)) continue;
        // 有一边没渲染出来就跳过（见 anchors() 里那段注释）
        if (before.anchors[key].w === 0 || after.anchors[key].w === 0) continue;
        compared.push(key);
        // 比「相对色块左边缘的偏移」，这样即使页面滚动过也公平
        const b = before.anchors[key].x - before.blockX;
        const a = after.anchors[key].x - after.blockX;
        expect(
          Math.abs(a - b),
          `锚点「${key}」进出编辑态挪了 ${(a - b).toFixed(1)}px（应该是 0）`
        ).toBeLessThanOrEqual(0.5);
        // 竖直方向：字（女、$、·）在两态里都是同一种文字，应该一点不差。
        // 输入框（姓名 / 地点 / 金额）的框高跟文字行盒不是一回事，不比 y
        if (["女", "$", "·"].includes(key)) {
          const by = before.anchors[key].y - before.blockY;
          const ay = after.anchors[key].y - after.blockY;
          expect(
            Math.abs(ay - by),
            `锚点「${key}」进出编辑态上下挪了 ${(ay - by).toFixed(2)}px（应该是 0）`
          ).toBeLessThanOrEqual(0.2);
        }
      }
      // 万一哪天选择器全失配、一个锚点都没比到，测试会「静静地通过」——
      // 那比挂掉还糟，所以兜一下
      expect(compared.length, "一个锚点都没量到，这条测试等于没跑").toBeGreaterThan(1);
    });
  }

  // 上面那条量的是「男」「女」这几个字；数字在分配态是输入框里的值，Range 量不到。
  // 所以再按**像素**比一次：同一个色块、同一块区域截图，第二行文字的竖直重心两态必须一样。
  // 用户「肉眼都看得出来」的就是这个（2026-12-09 第二次报），缩放 / 高清屏都要成立。
  // 2026-12-10 第三次报是在 Safari 应用里：这一组在 webkit 项目里也跑（playwright.config.ts）
  for (const [label, dpr, zoom] of [
    ["高清屏 100%", 2, "100"],
    ["高清屏 90%", 2, "90"],
    ["高清屏 125%", 2, "125"],
    // 用户平时开 150%（2026-12-10 报的就是这个倍数）
    ["高清屏 150%", 2, "150"],
    ["高清屏 175%", 2, "175"],
  ] as const) {
    test.describe(label, () => {
      test.use({ deviceScaleFactor: dpr });
      test(`「男…女…」那一行按像素看两态不上下挪（${label}）`, async ({ page }) => {
        await gotoOverview(page);
        if (zoom !== "100") await page.locator("select:has(option[value='125'])").first().selectOption(zoom);
        for (const id of [MAIN, SHORT_NAME]) {
          await page.locator(`a[data-order-id="${id}"]`).first().scrollIntoViewIfNeeded();
          const before = await row2InkCentroid(page, id, dpr);
          await page.locator(`a[data-order-id="${id}"]`).first().click();
          await page.locator(`[data-order-id="${id}"] input[name="customer_name"]`).waitFor();
          await page.mouse.move(0, 0);
          const after = await row2InkCentroid(page, id, dpr, before.region);
          expect(
            Math.abs(after.y - before.y),
            `${id}：「男…女…」那行进编辑态上下挪了 ${(after.y - before.y).toFixed(2)} 个 CSS 像素（应该是 0）`
          ).toBeLessThanOrEqual(0.1);
          await page.keyboard.press("Escape");
          await expect(page.locator(`[data-assign-editor="${id}"]`)).toHaveCount(0);
        }
      });
    });
  }

  test("撤销叉平时不占位置，鼠标移到那个资源上才出现", async ({ page }) => {
    await gotoOverview(page, `?assign=${MAIN}`);
    const x = page.locator(`[data-order-id="${MAIN}"] .assign-card-x`).first();
    await expect(x).toHaveCSS("position", "absolute");
    await expect(x).toHaveCSS("opacity", "0");
    await expect(x).toHaveCSS("pointer-events", "none");

    await page.locator(`[data-order-id="${MAIN}"] .assign-card`).first().hover();
    await expect(x).toHaveCSS("opacity", "1");
  });
});

test.describe("点下去要立刻有反应", () => {
  // 整页重渲染要 400ms 上下，那段时间里必须先把「点到了」画出来。
  // 出过两次：一次是压根没画；一次是在分配态里换单时，被上一单的浮动条骗得
  // 立刻把假状态撤了。
  async function pressAndRead(page: Page, orderId: string) {
    return page.evaluate((id) => {
      const link = document.querySelector<HTMLElement>(`a[data-order-id="${id}"]`)!;
      link.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0 })
      );
      // 同一帧内读 —— 这就是「跟不跟手」的定义
      const block = document.querySelector(`[data-order-id="${id}"]`)!;
      const bar = document.querySelector('div[aria-hidden="true"] input');
      return {
        ring: getComputedStyle(block).boxShadow !== "none",
        bar: !!bar,
      };
    }, orderId);
  }

  test("从普通态点一单：同一帧就有光圈和浮动条", async ({ page }) => {
    await gotoOverview(page);
    expect(await pressAndRead(page, MAIN)).toEqual({ ring: true, bar: true });
  });

  test("**已经在分配态里再点另一单**：同样立刻有反应，而且不会闪一下就没", async ({
    page,
  }) => {
    await gotoOverview(page, `?assign=${SHORT_NAME}`);
    expect(await pressAndRead(page, MAIN)).toEqual({ ring: true, bar: true });
    // 上一单的真浮动条还挂着，早先的实现会在这里把假状态立刻撤掉
    await page.waitForTimeout(200);
    const still = await page.evaluate((id) => {
      const block = document.querySelector(`[data-order-id="${id}"]`)!;
      return {
        ring: getComputedStyle(block).boxShadow !== "none",
        bar: !!document.querySelector('div[aria-hidden="true"] input'),
      };
    }, MAIN);
    expect(still).toEqual({ ring: true, bar: true });
  });

  test("落定之后光圈还在，而且是服务端渲染那一份", async ({ page }) => {
    await gotoOverview(page);
    await page.locator(`a[data-order-id="${MAIN}"]`).first().click();
    await page.locator(`[data-order-id="${MAIN}"] input[name="customer_name"]`).waitFor();
    // 抢画的规则撤掉之后，圈得由 React 自己的内联样式接住 ——
    // 早先有一版把 React 那份也擦了，分配态反而没有圈
    const block = page.locator(`[data-order-id="${MAIN}"]`).first();
    await expect(block).not.toHaveCSS("box-shadow", "none");
  });
});

test.describe("进出分配态全在浏览器里：不回服务端，当场完成", () => {
  // 原来进 / 出分配态各是一次服务端导航（真数据一季 1800 单，一次一两秒）。现在 InstantAssign
  // 在浏览器里画编辑框、资源清单、浮动条；退出时色块先画成新值，写库在后台，存不上撤回。

  const editor = (page: Page, id: string) => page.locator(`[data-assign-editor="${id}"]`);
  const block = (page: Page, id: string) => page.locator(`a[data-order-id="${id}"][data-edit-seg]`);

  test("点一下：同一帧就是能打字的编辑框、左边清单换成这一单、顶上是能打字的浮动条", async ({ page }) => {
    await gotoOverview(page);
    expect(await page.locator('[data-resource-id="s-female"]').innerText()).not.toContain("✓ 已配");
    const got = await page.evaluate((id) => {
      document.querySelector<HTMLElement>(`a[data-order-id="${id}"][data-edit-seg]`)!.click();
      // 同一帧内读
      const bar = document.querySelector(`[data-assign-bar="${id}"]`);
      return {
        typeable: !!document.querySelector(`[data-assign-editor="${id}"] input[name="customer_name"]`),
        assignedTick: document.querySelector('[data-resource-id="s-female"]')!.textContent!.includes("✓ 已配"),
        barTypeable: !!bar?.querySelector("input:not([type=hidden])"),
        url: new URL(location.href).searchParams.get("assign"),
      };
    }, MAIN);
    expect(got).toEqual({ typeable: true, assignedTick: true, barTypeable: true, url: MAIN });
  });

  test("**点一下不发请求**：进分配态不回服务端", async ({ page }) => {
    await gotoOverview(page);
    const requests: string[] = [];
    page.on("request", (r) => {
      // 只数这一下点击可能引起的：导航（不是预取的），或者 URL 上带着这一单的。
      // 侧边栏「排期总览」那个链接加载完会自己预取一次（next-router-prefetch，不带 assign），
      // CI 机器慢的时候正好落在这段时间里 —— 跟点色块无关，不算（降速 4 倍跑抓到的）
      const prefetch = r.headers()["next-router-prefetch"] === "1";
      if (r.url().includes("/admin/overview") && (!prefetch || r.url().includes("assign="))) {
        requests.push(r.url());
      }
    });
    await block(page, MAIN).click();
    await editor(page, MAIN).waitFor();
    await page.waitForTimeout(500);
    expect(requests).toEqual([]);
  });

  test("改了名字、点空白退出：编辑框当场没了、色块当场是新名字；后台真存进去了", async ({ page }) => {
    await gotoOverview(page);
    // 后台存故意拖 3 秒：「当场」要证明的是**不等**存完、不等刷新。不拖的话本地存得太快，
    // 撤掉「先画上去」那层（blockPatch）这条照样绿 —— 等于没测
    await page.route("**/admin/overview/save-field", async (r) => {
      await new Promise((res) => setTimeout(res, 3000));
      await r.continue();
    });
    await block(page, SHORT_NAME).click();
    await editor(page, SHORT_NAME).locator('input[name="customer_name"]').fill("xhs改");
    await clickBlank(page); // 空白处
    // 当场：存还在路上（拖着 3 秒），编辑框已经没了、色块已经是新名字
    await expect(editor(page, SHORT_NAME)).toHaveCount(0, { timeout: 500 });
    await expect(block(page, SHORT_NAME)).toContainText("xhs改", { timeout: 500 });
    await page.unroute("**/admin/overview/save-field");
    expect(new URL(page.url()).searchParams.get("assign")).toBeNull();
    // 后台存进去了：重新打开页面，服务端画出来的就是新名字
    await expect.poll(async () => {
      await gotoOverview(page);
      return block(page, SHORT_NAME).innerText();
    }).toContain("xhs改");
    // 改回去，别影响后面的测试（走浮动条上的「完成」退出，顺便验这条路）
    await block(page, SHORT_NAME).click();
    await editor(page, SHORT_NAME).locator('input[name="customer_name"]').fill("xhs");
    await page.locator(`[data-assign-bar="${SHORT_NAME}"] a`, { hasText: "完成" }).click();
    await expect(editor(page, SHORT_NAME)).toHaveCount(0);
    await expect.poll(async () => {
      await gotoOverview(page);
      return block(page, SHORT_NAME).innerText();
    }).not.toContain("xhs改");
  });

  test("Esc：不存，回到原样", async ({ page }) => {
    await gotoOverview(page);
    await block(page, SHORT_NAME).click();
    await editor(page, SHORT_NAME).locator('input[name="customer_name"]').fill("不该存");
    await page.keyboard.press("Escape");
    await expect(editor(page, SHORT_NAME)).toHaveCount(0);
    await expect(block(page, SHORT_NAME)).not.toContainText("不该存");
    await gotoOverview(page);
    await expect(block(page, SHORT_NAME)).not.toContainText("不该存");
  });

  test("**存不上：撤回原样、重新打开编辑框（框里是刚才打的）、说出原因** —— 不能让人以为存好了", async ({ page }) => {
    await gotoOverview(page);
    await page.route("**/admin/overview/save-field", (r) =>
      r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "模拟：数据库出错" }) })
    );
    await block(page, SHORT_NAME).click();
    await editor(page, SHORT_NAME).locator('input[name="customer_name"]').fill("存不上的名字");
    await clickBlank(page);
    await expect(page.getByText("没存上：模拟：数据库出错")).toBeVisible();
    await expect(editor(page, SHORT_NAME).locator('input[name="customer_name"]')).toHaveValue("存不上的名字");
    // 底下那段普通态（藏着的）已经撤回原名
    await expect(block(page, SHORT_NAME)).not.toContainText("存不上的名字");
    await page.unroute("**/admin/overview/save-field");
    await page.keyboard.press("Escape");
    await gotoOverview(page);
    await expect(block(page, SHORT_NAME)).not.toContainText("存不上的名字");
  });

  test("编辑 A 的时候点 B：A 改的存了，B 当场打开", async ({ page }) => {
    await gotoOverview(page);
    await block(page, SHORT_NAME).click();
    await editor(page, SHORT_NAME).locator('input[name="customer_name"]').fill("xhs切换");
    await block(page, MAIN).click();
    await expect(editor(page, MAIN)).toHaveCount(1);
    await expect(editor(page, SHORT_NAME)).toHaveCount(0);
    await expect(block(page, SHORT_NAME)).toContainText("xhs切换");
    await expect.poll(async () => {
      await gotoOverview(page);
      return block(page, SHORT_NAME).innerText();
    }).toContain("xhs切换");
    // 改回去
    await block(page, SHORT_NAME).click();
    await editor(page, SHORT_NAME).locator('input[name="customer_name"]').fill("xhs");
    await page.keyboard.press("Enter");
    await expect(editor(page, SHORT_NAME)).toHaveCount(0);
    await expect.poll(async () => {
      await gotoOverview(page);
      return block(page, SHORT_NAME).innerText();
    }).not.toContain("xhs切换");
  });

  test("带着 ?assign= 打开（刷新、分享的链接）：直接就是这一单的分配态", async ({ page }) => {
    await gotoOverview(page, `?assign=${MAIN}`);
    await expect(editor(page, MAIN).locator('input[name="customer_name"]')).toBeVisible();
    await expect(page.locator(`[data-assign-bar="${MAIN}"]`)).toBeVisible();
  });
});

test.describe("一天的单子也放得下", () => {
  // 一天的色块内宽只有 136px。曾经为了腾地方，把状态下拉框在
  // @container (max-width:180px) 里整个藏掉 —— 等于一天的单子改不了状态。
  test("状态下拉框在一天的单子上也要在，而且显示得下完整标签", async ({ page }) => {
    await gotoOverview(page, `?assign=${SHORT_NAME}`);
    const sel = page.locator("#assign-active-block .assign-status select");
    await expect(sel).toBeVisible();

    const fit = await page.evaluate(() => {
      const s = document.querySelector<HTMLSelectElement>(
        "#assign-active-block .assign-status select"
      )!;
      // 这个 select 在 flex 里被挤过，量它本身只知道「挤成了多宽」。
      // 想知道「不挤时要多宽」得另起一个探针，摆到容器外面 width:auto 量。
      // **不写死像素**：CI 是 Linux，字体度量跟本地不一样，写死了必然飘
      const cs = getComputedStyle(s);
      const probe = s.cloneNode(true) as HTMLSelectElement;
      probe.style.cssText =
        `position:absolute;visibility:hidden;width:auto;min-width:0;` +
        `font-size:${cs.fontSize};padding:${cs.padding};height:${cs.height};` +
        `box-sizing:border-box;appearance:${cs.appearance};` +
        `-webkit-appearance:${cs.appearance}`;
      document.body.appendChild(probe);
      const need = probe.getBoundingClientRect().width;
      probe.remove();
      return {
        got: s.getBoundingClientRect().width,
        need,
        label: s.options[s.selectedIndex]?.text ?? "",
        blockWidth: document
          .getElementById("assign-active-block")!
          .getBoundingClientRect().width,
      };
    });

    expect(
      fit.got,
      `色块内宽 ${fit.blockWidth}px，状态框只分到 ${fit.got}px，` +
        `显示「${fit.label}」要 ${fit.need}px` +
        `（余量 ${(fit.got - fit.need).toFixed(2)}px）`
    ).toBeGreaterThanOrEqual(fit.need);
  });
});

test.describe("多选改状态", () => {
  test("⌘+点两单：出现「已选 N 单」，分配浮动条让位", async ({ page }) => {
    await gotoOverview(page, `?assign=${MAIN}`);
    await expect(page.locator("[data-assign-bar]")).toBeVisible();

    await page
      .locator(`a[data-order-id="${SHORT_NAME}"]`)
      .first()
      .click({ modifiers: ["ControlOrMeta"] });

    // 正在配的那一单也要算进选中 —— 人的理解里「点开」就是选中了
    await expect(page.getByText(/已选 2 单/)).toBeVisible();
    await expect(page.locator("[data-assign-bar]")).toHaveCount(0);
  });

  test("按 Esc 清空选中，不留任何残余的边框", async ({ page }) => {
    await gotoOverview(page);
    // 点之前每个色块的内联阴影。**有的色块本来就有**（非主要管理员的单，边框里叠一层他的颜色，
    // lib/orderFrame.ts），所以判据是「跟点之前一样」，不是「没有」
    const shadowsBefore = await page.evaluate(() =>
      Array.from(document.querySelectorAll("[data-order-id]")).map((e) => (e as HTMLElement).style.boxShadow)
    );
    await page
      .locator(`a[data-order-id="${MAIN}"]`)
      .first()
      .click({ modifiers: ["ControlOrMeta"] });
    await page
      .locator(`a[data-order-id="${SHORT_NAME}"]`)
      .first()
      .click({ modifiers: ["ControlOrMeta"] });
    await expect(page.getByText(/已选 2 单/)).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByText(/已选 2 单/)).toHaveCount(0);

    // 「还有一单看着是选中的」有三个来源，这条测试要一次盖全 —— 前两个各修过一轮，
    // 第三个连着漏了三次，就是因为这里只查了 outline-style === "solid"：
    //   1. 抢画的光圈直接改内联样式，退出之后赖着不走
    //   2. 多选的描边（outline: 2px solid）没跟着清
    //   3. **浏览器自己的焦点圈**：点色块让那个 <a> 拿了焦点，一按 Esc，Chrome 的
    //      :focus-visible 判定翻转，给它画一圈默认焦点圈 —— 计算出来是
    //      `outline-style: auto`，不是 solid，所以从这儿溜过去了
    const leftovers = await page.evaluate((before) =>
      Array.from(document.querySelectorAll("[data-order-id]"))
        .filter((e, i) => {
          const cs = getComputedStyle(e);
          return (
            cs.outlineStyle !== "none" || (e as HTMLElement).style.boxShadow !== before[i]
          );
        })
        .map((e) => (e as HTMLElement).dataset.orderId),
      shadowsBefore
    );
    expect(leftovers, "Esc 之后还有色块留着选中/抢画/焦点的痕迹").toEqual([]);

    // 焦点本身也得放掉。上面那条查的是「看不看得见」，这条查的是根因：
    // 焦点还留在色块上的话，下次再敲键盘同一个圈就会再冒出来
    const focused = await page.evaluate(
      () => !!(document.activeElement as HTMLElement | null)?.closest?.("[data-order-id]")
    );
    expect(focused, "Esc 之后焦点还留在某个色块上").toBe(false);
  });


  // 普通点击（没按 ⌘/shift）的语义是**重新开始**，不是「跟多选无关」。
  // 原来写成后者，漏出两个洞，下面两条各钉一个。
  test("选着两单时普通点第三单：变成单选那一单，不是加进去", async ({ page }) => {
    await gotoOverview(page);
    await page
      .locator(`a[data-order-id="${MAIN}"]`)
      .first()
      .click({ modifiers: ["ControlOrMeta"] });
    await page
      .locator(`a[data-order-id="${SHORT_NAME}"]`)
      .first()
      .click({ modifiers: ["ControlOrMeta"] });
    await expect(page.getByText(/已选 2 单/)).toBeVisible();

    // 不按任何修饰键点第三单
    await page.locator(`a[data-order-id="${THIRD}"]`).first().click();

    // 之前这儿会变成「已选 3 单」：普通点击不清选中，接着「把正在配的那一单
    // 折进选中」的 effect 一看还有选中，把第三单也收了进去
    await expect(page.getByText(/已选 \d+ 单/)).toHaveCount(0);
    // 普通点击该做的事照做：进那一单的分配态
    await expect(page).toHaveURL(new RegExp(`assign=${THIRD}`));
    const lit = await page.evaluate(
      () =>
        new Set(
          Array.from(document.querySelectorAll("[data-order-id]"))
            .filter((e) => getComputedStyle(e).outlineStyle !== "none")
            .map((e) => (e as HTMLElement).dataset.orderId)
        ).size
    );
    expect(lit, "普通点击之后还有别的单子亮着多选的框").toBeLessThanOrEqual(1);
  });

  test("选着两单时点空白处：多选取消掉", async ({ page }) => {
    await gotoOverview(page);
    await page
      .locator(`a[data-order-id="${MAIN}"]`)
      .first()
      .click({ modifiers: ["ControlOrMeta"] });
    await page
      .locator(`a[data-order-id="${SHORT_NAME}"]`)
      .first()
      .click({ modifiers: ["ControlOrMeta"] });
    await expect(page.getByText(/已选 2 单/)).toBeVisible();

    await clickBlank(page);

    // 原来空白处压根没人管：ClickOutsideDeselect 只在分配态里挂着，
    // 不在分配态的时候那批蓝框就一直赖着
    await expect(page.getByText(/已选 \d+ 单/)).toHaveCount(0);
  });

  test("操作条自己点不掉自己", async ({ page }) => {
    await gotoOverview(page);
    await page
      .locator(`a[data-order-id="${MAIN}"]`)
      .first()
      .click({ modifiers: ["ControlOrMeta"] });
    await page
      .locator(`a[data-order-id="${SHORT_NAME}"]`)
      .first()
      .click({ modifiers: ["ControlOrMeta"] });

    // 在操作条上点一下也是一次「点在订单以外」，要是照样清空，
    // 这条操作条会连同它自己一起消失，点了个寂寞。
    // **得是真的 click**：selectOption 走的是 DOM 赋值，压根不发 click 事件，
    // 那道护栏根本不会被碰到，这条断言就是死的（写的时候就这么错过一次）
    await page.locator("[data-bulk-bar]").getByText(/已选 2 单/).click();
    await expect(page.getByText(/已选 2 单/)).toBeVisible();

    // 顺带确认这条上的控件还能用
    await page.locator("[data-bulk-bar] select").selectOption({ index: 1 });
    await expect(page.getByText(/已选 2 单/)).toBeVisible();
  });
});

test.describe("建单弹窗的人数框", () => {
  // 这两个框原来是数字 state（value={male} + Number(e.target.value)），
  // 踩到了 React 对受控 <input type="number"> 的两个特殊处理，见 lib/party.ts 的
  // parseCount 注释。表现是：清不空、而且「01」擦不掉。
  async function openPopup(page: import("@playwright/test").Page, admin: string | null = "admin-admin1") {
    await gotoOverview(page, "", admin);
    const grid = page.locator("[data-new-order-grid]").first();
    const box = (await grid.boundingBox())!;
    const vw = page.viewportSize()!.width;
    // 日历是横着滚的，这一段的 box.x 往往是负的（左边已经滚出去了），
    // 直接拿 box.x + 一点 会点到屏幕外面。取它和视口的交集
    const x = (Math.max(box.x, 0) + Math.min(box.x + box.width, vw)) / 2;
    // 往这一段最下面的空泳道里双击，避开上面那几个订单色块
    await page.mouse.dblclick(x, box.y + box.height - 20);
    await page.locator('[data-new-order-popup="true"]').waitFor();
  }

  test("打的是几就是几：不会变成「01」，也删得空", async ({ page }) => {
    await openPopup(page);
    const male = page.locator('[data-new-order-popup="true"] input[type="number"]').first();

    // 默认空着（占位符是 0），所以没有一个现成的 "0" 等着被打在前面
    await expect(male).toHaveValue("");

    await male.click();
    await male.type("1");
    // 原来这里是 "01"：Number("01") 得 1，state 对了，但 React 更新受控 number 框
    // 用的是宽松比较（"01" != 1 为假），就认为不用改 DOM，01 一直留在框里
    await expect(male).toHaveValue("1");

    // 删得空。原来清空会被立刻塞回 "0"（value===0 && node.value==='' 那个特例）
    await male.press("Backspace");
    await expect(male).toHaveValue("");
  });

  test("人数框上没有那个 ▾（datalist 的下拉箭头）", async ({ page }) => {
    await openPopup(page);
    const lists = await page
      .locator('[data-new-order-popup="true"] input[type="number"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("list")));
    expect(lists.filter(Boolean), "人数框还挂着 datalist，Chrome 会给它画一个 ▾").toEqual([]);
  });

  test("只差昵称时不多写一行提示，点「创建」由 required 拦住", async ({ page }) => {
    await openPopup(page);
    const create = page.getByRole("button", { name: "创建" });
    // 只差昵称的时候不灰、也不写一行「填一下客人的昵称」：框就在正上方空着
    await expect(create).toBeEnabled();
    await expect(page.getByText("填一下客人的昵称")).toHaveCount(0);
    // 点了也建不出来：required 拦着，弹框还开着
    await create.click();
    await expect(page.locator('[data-new-order-popup="true"]')).toBeVisible();
    expect(
      await page.getByPlaceholder("客人昵称").evaluate((el) => (el as HTMLInputElement).validity.valueMissing)
    ).toBe(true);

    await page.getByPlaceholder("客人昵称").fill("测试客户");
    await expect(create).toBeEnabled();
    // 那个位置是「记到谁名下」的下拉，默认当前身份 —— 切错了身份，点「创建」之前还看得见、还能改
    await expect(page.getByLabel("客人记到谁名下")).toHaveValue("admin-admin1");
  });

  test("金额按设置里的每人每天单价自动填（Alpha 40 / Beta 50），能改", async ({ page }) => {
    await openPopup(page);
    const popup = page.locator('[data-new-order-popup="true"]');
    const [male, female] = [popup.locator('input[type="number"]').nth(0), popup.locator('input[type="number"]').nth(1)];
    const perDay = page.getByPlaceholder("单价");
    const total = popup.getByPlaceholder("选填", { exact: true });
    // 双击出来的是一天
    const days = Number((await popup.getByText(/（\d+天）/).textContent())!.match(/\d+/)![0]);

    // 地点没填、开关在「全部」：不猜
    await expect(perDay).toHaveValue("");
    await male.fill("2");
    await page.getByPlaceholder("去哪个地点（选填）").fill("locaa");
    await expect(perDay).toHaveValue("40");
    await expect(total).toHaveValue(String(40 * days * 2));
    // 换成 Beta 的地点，单价跟着换
    await page.getByPlaceholder("去哪个地点（选填）").fill("locbp");
    await expect(perDay).toHaveValue("50");
    await expect(total).toHaveValue(String(50 * days * 2));
    // 人数变了总价跟着变
    await female.fill("1");
    await expect(total).toHaveValue(String(50 * days * 3));
    // 自己改了总价就不再自动算
    await total.fill("123");
    await male.fill("4");
    await expect(total).toHaveValue("123");
    // 自己改单价：总价回到跟着单价算；之后换地点也不再覆盖单价
    await perDay.fill("45");
    await expect(total).toHaveValue(String(45 * days * 5));
    await page.getByPlaceholder("去哪个地点（选填）").fill("locaa");
    await expect(perDay).toHaveValue("45");
  });

  test("地点名候选是自己画的：说明不截断，↓ 回车 / 点一下填进去，回车不建单", async ({ page }) => {
    await openPopup(page);
    const popup = page.locator('[data-new-order-popup="true"]');
    const input = page.getByPlaceholder("去哪个地点（选填）");
    // 原生 datalist 的样子归浏览器管（Chrome 一更新说明就被截成「Locam（VT）·」），不许再挂回去
    await input.click();
    await input.pressSequentially("ok");
    expect(await input.getAttribute("list")).toBeNull();
    const hit = page.locator('[data-location-hit="locam"]');
    await expect(hit).toBeVisible();
    await expect(hit).toContainText("Locam（VT） · 东北 · Alpha");
    expect(await hit.evaluate((el) => el.scrollWidth <= el.clientWidth), "候选那一行被截断了").toBe(true);
    // 整个下拉都在窗口里（弹窗靠右的时候往左挪）
    const box = (await page.locator("[data-location-hits]").boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);

    // ↓ + 回车 = 填入；那一下回车不往外传，弹窗还开着
    await page.route("**/admin/overview/create-order", (r) => r.fulfill({ status: 400, json: { error: "测试不真建" } }));
    let posted = false;
    page.on("request", (r) => {
      if (r.url().includes("/admin/overview/create-order")) posted = true;
    });
    await input.press("ArrowDown");
    await input.press("Enter");
    await expect(input).toHaveValue("locam");
    await expect(page.locator("[data-location-hits]")).toHaveCount(0);
    await expect(popup).toBeVisible();
    expect(posted).toBe(false);

    // 点一下也填得进去，焦点留在框里
    await input.fill("");
    await input.pressSequentially("whis");
    await page.locator('[data-location-hit="locaj"]').click();
    await expect(input).toHaveValue("locaj");
    await expect(input).toBeFocused();
    await expect(popup).toBeVisible();

    // Esc 先只收起候选，不关弹窗
    await input.fill("");
    await input.pressSequentially("s");
    await expect(page.locator("[data-location-hits]")).toBeVisible();
    await input.press("Escape");
    await expect(page.locator("[data-location-hits]")).toHaveCount(0);
    await expect(popup).toBeVisible();
  });

  test("**没选身份就不让建**，并且说出来", async ({ page }) => {
    // 一台还没选过身份的电脑：不知道这个客人该记在谁名下
    await openPopup(page, null);
    await page.getByPlaceholder("客人昵称").fill("测试客户");
    await expect(page.getByRole("button", { name: "创建" })).toBeDisabled();
    // 下拉空着、写着「选一个」；在弹窗里选了人就能建（不用先去标题旁边切）
    const provider = page.getByLabel("客人记到谁名下");
    await expect(provider).toHaveValue("");
    await expect(provider.locator("option:checked")).toHaveText("选一个");
    await provider.selectOption({ label: "admin2" });
    await expect(page.getByRole("button", { name: "创建" })).toBeEnabled();
  });

  test("弹窗里改了记到谁名下，提交的就是选的人（当前身份不变）", async ({ page }) => {
    await openPopup(page);
    await page.getByPlaceholder("客人昵称").fill("测试客户");
    await page.getByLabel("客人记到谁名下").selectOption({ label: "admin2" });
    // 只看发出去的是什么，不真建：假库是整个跑测试期间共用的，真建一单后面「按管理员筛」那几条就数错了
    await page.route("**/admin/overview/create-order", (r) => r.fulfill({ status: 400, json: { error: "测试不真建" } }));
    const req = page.waitForRequest((r) => r.url().includes("/admin/overview/create-order"));
    await page.getByRole("button", { name: "创建" }).click();
    expect((await req).postDataJSON().admin_id).toBe("admin-admin2");
    await expect(page.getByLabel("当前身份")).toHaveValue("admin-admin1");
  });

  test("中文输入法上屏的回车不建单，再按一次普通回车才建", async ({ page }) => {
    await openPopup(page);
    const name = page.getByPlaceholder("客人昵称");
    await name.fill("dww");
    // 不真建（同上：假库共用，真建会让后面的测试数错）
    await page.route("**/admin/overview/create-order", (r) => r.fulfill({ status: 400, json: { error: "测试不真建" } }));
    let posts = 0;
    page.on("request", (r) => {
      if (r.url().includes("/admin/overview/create-order")) posts++;
    });
    // 真输入法打不出来，按浏览器发的样子造：Chrome 是 isComposing，Safari 是 isComposing=false + keyCode 229
    await name.evaluate((el) => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, isComposing: true, bubbles: true, cancelable: true }));
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, isComposing: false, bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(400);
    expect(posts).toBe(0);
    await expect(page.locator('[data-new-order-popup="true"]')).toBeVisible();
    const req = page.waitForRequest((r) => r.url().includes("/admin/overview/create-order"));
    await name.press("Enter");
    await req;
  });

  test("标题旁边切身份，建单弹窗跟着变", async ({ page }) => {
    await gotoOverview(page, "", null);
    await page.getByLabel("当前身份").selectOption({ label: "admin2" });
    // 切完是 router.refresh()，等下拉显示成 admin2 再往下走
    await expect(page.getByLabel("当前身份")).toHaveValue("admin-admin2");
    const cookies = await page.context().cookies();
    expect(cookies.find((c) => c.name === "admin_id")?.value).toBe("admin-admin2");

    const grid = page.locator("[data-new-order-grid]").first();
    const box = (await grid.boundingBox())!;
    const vw = page.viewportSize()!.width;
    await page.mouse.dblclick((Math.max(box.x, 0) + Math.min(box.x + box.width, vw)) / 2, box.y + box.height - 20);
    await page.locator('[data-new-order-popup="true"]').waitFor();
    await page.getByPlaceholder("客人昵称").fill("测试客户");
    await expect(page.getByLabel("客人记到谁名下")).toHaveValue("admin-admin2");
  });
});

test.describe("按管理员筛 / 管理员的边框颜色", () => {
  // 种子：主要管理员是 admin2；只有 ord-main 写了是 Admin1 的，别的单都没写（= 算 admin2 的）
  const ids = (page: Page) =>
    page
      .locator("[data-order-id]")
      .evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-order-id")))]);

  test("筛 Admin1 只剩他的单；筛 admin2 是其余的（没写是谁的也算她的）", async ({ page }) => {
    await gotoOverview(page);
    const all = await ids(page);
    expect(all.length).toBeGreaterThan(1);

    await gotoOverview(page, "?oadmin=admin-admin1");
    expect(await ids(page)).toEqual([MAIN]);

    await gotoOverview(page, "?oadmin=admin-admin2");
    const admin2 = await ids(page);
    expect(admin2).not.toContain(MAIN);
    expect(admin2.length).toBe(all.length - 1);
  });

  test("**切筛选不回服务端**：选了当场只剩他的单、地址栏跟着变；清除当场回来", async ({ page }) => {
    await gotoOverview(page);
    const all = await ids(page);
    const rsc: string[] = [];
    page.on("request", (r) => {
      if (isPageDataRequest(r)) rsc.push(r.url());
    });
    await page.locator('select[name="oadmin"]').selectOption("admin-admin1");
    await expect.poll(() => ids(page)).toEqual([MAIN]);
    expect(new URL(page.url()).searchParams.get("oadmin")).toBe("admin-admin1");

    await page.getByRole("link", { name: "清除" }).first().click();
    await expect.poll(async () => (await ids(page)).length).toBe(all.length);
    expect(new URL(page.url()).searchParams.get("oadmin")).toBeNull();
    expect(rsc).toEqual([]);

    // 刷新还是这个筛选（地址栏就是唯一出处）
    await page.locator('select[name="oadmin"]').selectOption("admin-admin1");
    await page.reload();
    await page.locator("body[data-overview-ready]").waitFor({ state: "attached" });
    expect(await ids(page)).toEqual([MAIN]);
  });

  test("设了主要管理员就没有「没标」这个选项", async ({ page }) => {
    await gotoOverview(page);
    const labels = await page.locator('select[name="oadmin"] option').allTextContents();
    expect(labels).toEqual(["全部管理员", "Admin1", "admin2"]);
  });

  test("下拉里选了，地址栏跟着变（刷新、收藏都还在）", async ({ page }) => {
    await gotoOverview(page);
    await page.locator('select[name="oadmin"]').selectOption({ label: "Admin1" });
    await expect(page).toHaveURL(/oadmin=admin-admin1/);
    await expect(page.locator('select[name="oadmin"]')).toHaveValue("admin-admin1");
  });

  test("**只有非主要管理员的单带颜色边框**，选中时加重", async ({ page }) => {
    await gotoOverview(page);
    const frame = (id: string) =>
      page.locator(`[data-order-id="${id}"]`).first().evaluate((el) => {
        const cs = getComputedStyle(el);
        return { border: cs.borderTopColor, shadow: cs.boxShadow };
      });
    const admin1Color = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--admin-1").trim()
    );
    const toRgb = (hex: string) =>
      `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

    // Admin1 的单：边框是他的颜色，不叠那一层（太扎眼）
    const admin1 = await frame(MAIN);
    expect(admin1.border).toBe(toRgb(admin1Color));
    expect(admin1.shadow).not.toContain("inset");

    // 没写是谁的（= admin2 的）：保持原样，没有那层
    const plain = await frame(SHORT_NAME);
    expect(plain.border).not.toBe(toRgb(admin1Color));
    expect(plain.shadow).not.toContain("inset");

    // 图例只列 Admin1
    await expect(page.locator("[data-admin-legend]")).toHaveText(["L Alpha"]);

    // 选中 Admin1 的单：颜色还在，而且加重了（往里叠一层）
    await gotoOverview(page, `?assign=${MAIN}`);
    const selected = await frame(MAIN);
    expect(selected.border).toBe(toRgb(admin1Color));
    expect(selected.shadow).toMatch(/1px inset|inset 0px 0px 0px 1px/);
  });
});

test.describe("资源卡片要扁", () => {
  // 资源有一百多张，卡片高度直接决定一屏能看到几张。原来是三行
  // （名字+类型 / 年龄·生日 / 已排），把生日那一行并进第一行之后是两行，
  // 实测 72px → 54px。这条盯的是「别又变回三行」。
  test("名字和「年龄·生日」在同一行，整个资源只有两行", async ({ page }) => {
    await gotoOverview(page);
    const card = page.locator("#resource-panel [data-resource-id]").first();
    await card.waitFor();

    const shape = await card.evaluate((el) => {
      const body = el.querySelector("a")!;
      const rows = Array.from(body.children) as HTMLElement[];
      // 找到写着「N岁」的那个元素，和名字那个元素
      const all = Array.from(body.querySelectorAll("span")) as HTMLElement[];
      // 卡片上写的是生日，不是年龄 —— 两个都写是同一份信息写两遍
      const age = all.find((e) => /^\d{4}-\d{2}-\d{2}$/.test((e.textContent || "").trim()));
      const name = all.find(
        (e) => getComputedStyle(e).textOverflow === "ellipsis" && e.textContent?.trim()
      );
      const top = (e?: HTMLElement) => (e ? +e.getBoundingClientRect().top.toFixed(1) : null);
      return {
        rowCount: rows.length,
        ageText: age?.textContent?.trim() ?? null,
        nameTop: top(name),
        ageTop: top(age),
      };
    });

    expect(shape.ageText, "卡片上找不到生日").toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(shape.rowCount, "卡片又变回三行了，一屏能看到的资源会变少").toBe(2);
    // 同一行 —— 不比像素高度（字体在别的平台会不一样），比两段文字的上边缘是不是齐的
    expect(
      Math.abs((shape.nameTop ?? 0) - (shape.ageTop ?? 999)),
      `名字和年龄不在同一行（名字 top=${shape.nameTop}、年龄 top=${shape.ageTop}）`
    ).toBeLessThanOrEqual(3);
  });
});

test.describe("滚动条「不动就看不见」", () => {
  // 这套在日历那边修过三轮（transition 是死的、:hover 会让它常驻、颜色太深），
  // 而资源面板那份各写各的、一轮都没跟上 —— 正是 CLAUDE.md 记的那个老毛病：
  // 同一件事两份实现，改了一边忘了另一边。现在合成一份（ScrollbarFade），
  // 这两条盯着别再分家。
  test("日历和资源面板用的是同一份滚动条样式", async ({ page }) => {
    await gotoOverview(page);
    const css = await page.evaluate(() => {
      const all = Array.from(document.querySelectorAll("style"))
        .map((s) => s.textContent || "")
        .join("\n");
      const grab = (cls: string) => {
        const m = all.match(
          new RegExp("\\." + cls + "::-webkit-scrollbar-thumb\\s*\\{([^}]*)\\}")
        );
        return m ? m[1].replace(/\s+/g, " ").trim() : null;
      };
      return {
        cal: grab("cal-scroll"),
        panel: grab("panel-scroll"),
        // :hover 那条会让滚动条常驻 —— 鼠标本来就一直在这些区域上
        hover: /\.(cal|panel)-scroll:hover/.test(all),
      };
    });
    expect(css.cal, "日历的滚动条样式没找到").toBeTruthy();
    expect(css.panel, "资源面板的滚动条样式没找到").toBeTruthy();
    expect(css.panel, "两边的滚动条样式又分家了").toBe(css.cal);
    expect(css.hover, "加了 :hover，滚动条会一直显示着").toBe(false);
    // 颜色走 token，不是写死的 rgba —— 写死的黑在暗色模式下是黑压黑
    expect(css.cal).toContain("var(--scrollbar-thumb)");
  });

  test("资源面板滚完会自己淡掉", async ({ page }) => {
    // 把视口压矮，让这几个资源真的撑出滚动条（种子里只有三张）
    await page.setViewportSize({ width: 1280, height: 420 });
    await gotoOverview(page);
    const panel = page.locator(".panel-scroll");
    await panel.waitFor();

    const scrollable = await panel.evaluate((el) => el.scrollHeight > el.clientHeight + 1);
    expect(scrollable, "面板没溢出，这条测不到东西（视口再压矮点）").toBe(true);

    await panel.evaluate((el) => { el.scrollTop = 40; });
    // 等它显出来，不要设完 scrollTop 马上读：scroll 事件是下一帧才派发的，马上读就是在赌
    // 两次 evaluate 之间有没有过一帧 —— 机器稍慢一点就红（2026-10-14 跑 15 遍红过 1 遍）。
    // 等的上限是 expect.poll 的默认超时，一直没显出来照样红
    await expect
      .poll(() => panel.evaluate((el) => Number(el.style.getPropertyValue("--cal-thumb-a"))), {
        message: "滚了之后滚动条没显出来",
      })
      .toBeGreaterThan(0);
    const peak = await panel.evaluate((el) =>
      Number(el.style.getPropertyValue("--cal-thumb-a"))
    );

    // 停手 1.4 秒之后开始淡，这里等到淡出区间里再看一眼
    await page.waitForTimeout(2600);
    const later = await panel.evaluate((el) =>
      Number(el.style.getPropertyValue("--cal-thumb-a"))
    );
    expect(later, `停手之后没有在淡（一直是 ${peak}）`).toBeLessThan(peak);
  });
});

test.describe("男女进度不许被挤掉", () => {
  // 真出过：一天的单子配了两个资源，「男1/1 女1/1」被压成「男1/1 女…」——
  // 而「要几个资源、配了几张」正是这一格里最该先看见的东西。
  // 挤不下该让的是右边的物主名字。
  // 不去造一个刚好溢出的色块来测（那要靠字体宽度，换个平台就不准），
  // 直接钉住这个决定本身：两个状态都不许收缩。
  for (const [name, qs] of [["普通态", ""], ["分配态", `?assign=${MAIN}`]] as const) {
    test(`${name}：男女那一格 flex-shrink 是 0`, async ({ page }) => {
      await gotoOverview(page, qs);
      const el = page.locator(`[data-order-id="${MAIN}"] [data-need]`).first();
      await expect(el).toBeVisible();
      await expect(el).toHaveCSS("flex-shrink", "0");
    });
  }
});

test.describe("色块里的物主名字", () => {
  // 撞名怎么补字母由 lib/holderName.test.ts 管（12 条）。这条只管**接线**：
  // 页面真的用上了那张表，而不是还在写全名
  test("只写 first name，不写全名", async ({ page }) => {
    await gotoOverview(page);
    const row = page.locator(`[data-order-id="${MAIN}"] [data-card]`).first();
    await expect(row).toHaveText("sara");

    // 性别符号也去掉了 —— 看名字就知道男女，一行里两个符号挺占地方
    const block = page.locator(`[data-order-id="${MAIN}"]`).first();
    await expect(block).not.toContainText("♀");
    await expect(block).not.toContainText("♂");
  });
});

test.describe("日期带和订单色块一样高", () => {
  // 两边都是两行，高度就该一样 —— 对不上看着像没对齐。
  // 一度是 46 对 42：日期带的上下内边距是 4，色块是 2。
  // 现在 HEADER_ROW_HEIGHT 直接就是 ROW_HEIGHT，这条盯着别再分开。
  test("两个的高度是同一个数", async ({ page }) => {
    await gotoOverview(page);
    const h = await page.evaluate(() => {
      const head = document.querySelector("[data-today]") as HTMLElement | null;
      const blk = document.querySelector("a[data-order-id]") as HTMLElement | null;
      if (!head || !blk) throw new Error("日期带或订单色块没找到");
      const need = (el: HTMLElement) => {
        const cs = getComputedStyle(el);
        const rows = Array.from(el.children).map(
          (c) => (c as HTMLElement).getBoundingClientRect().height
        );
        const gap = parseFloat(cs.rowGap || "0") || 0;
        return +(
          rows.reduce((a, x) => a + x, 0) +
          gap * (rows.length - 1) +
          parseFloat(cs.paddingTop) +
          parseFloat(cs.paddingBottom) +
          parseFloat(cs.borderTopWidth) +
          parseFloat(cs.borderBottomWidth)
        ).toFixed(2);
      };
      return {
        head: +head.getBoundingClientRect().height.toFixed(2),
        blk: +blk.getBoundingClientRect().height.toFixed(2),
        // 各自装不装得下 —— 高度一样但有一边不够装，也不算对。
        // **不能用 scrollHeight 判断**：这两个盒子 overflow 不是 scroll，
        // 装不下的时候 scrollHeight 不一定大于 clientHeight，那样写出来是条
        // 永远绿的死断言（试过，压到 38px 都照样通过）。直接把行高加起来比。
        headNeed: need(head),
        blkNeed: need(blk),
      };
    });
    expect(h.head, `日期带 ${h.head}px、订单色块 ${h.blk}px，两边都是两行，高度该一样`).toBe(h.blk);
    expect(h.head, `日期带只有 ${h.head}px，装下两行要 ${h.headNeed}px`).toBeGreaterThanOrEqual(h.headNeed);
    expect(h.blk, `订单色块只有 ${h.blk}px，装下两行要 ${h.blkNeed}px`).toBeGreaterThanOrEqual(h.blkNeed);
  });
});

test.describe("资源清单的排序", () => {
  // 库里那条 .order("date_range_start") 排的是「资源什么时候开始生效」，
  // 跟挑资源这件事没关系。挑资源时脑子里的顺序要么是年龄、要么是出借频率。
  // 排法本身由 lib/resourceSort.test.ts 管（12 条），这三条管**接线**：
  // 默认真的按年龄排、菜单点得动、选中的记在 URL 上刷新还在。
  const maleNames = (page: import("@playwright/test").Page) =>
    page.evaluate(() => {
      // 男资源那一组：第一个 ResourceGroup
      const cards = Array.from(
        document.querySelectorAll("#resource-panel [data-resource-id]")
      ) as HTMLElement[];
      // 名字读卡片上的 data-resource-name，不按位置找：卡片左边加了头像之后，
      // 「链接的第一个子元素」就是头像了（2026-11-09 这条因此挂过）
      return cards.map((c) => c.dataset.resourceName ?? "");
    });

  test("默认按年龄从小到大", async ({ page }) => {
    await gotoOverview(page);
    const names = await maleNames(page);
    // 种子：zolan 1999-04-16（年轻）、jordan doe 1995-10-10、sara lee 1995-09-10
    expect(names.indexOf("zolan")).toBeLessThan(names.indexOf("jordan doe"));
  });

  test("菜单里选「年龄 大 → 小」，顺序真的反过来", async ({ page }) => {
    await gotoOverview(page);
    await page.locator('button[aria-label="排序方式"]').click();
    // 当前那档要打勾
    await expect(
      page.locator('[role="menuitemradio"][aria-checked="true"]')
    ).toHaveText(/年龄 小 → 大/);

    await page.getByRole("menuitemradio", { name: /年龄 大 → 小/ }).click();
    await expect(page).toHaveURL(/ssort=age-desc/);

    const names = await maleNames(page);
    expect(names.indexOf("jordan doe")).toBeLessThan(names.indexOf("zolan"));
  });

  test("排序记在 URL 上 —— 刷新还在", async ({ page }) => {
    await gotoOverview(page, "?ssort=freq-desc");
    await page.locator('button[aria-label="排序方式"]').click();
    await expect(
      page.locator('[role="menuitemradio"][aria-checked="true"]')
    ).toHaveText(/排得多的在前/);
  });
});

test.describe("推荐分配", () => {
  test("只看**这一单之前**那一次去的区域", async ({ page }) => {
    await gotoOverview(page, `?assign=${MAIN}`);
    const panel = page.locator("#resource-panel");

    // jordan 在本单之前去过 locbn（B 区），本单是 locbl（B 区）→ 推荐
    await expect(
      panel.locator('[data-resource-name="jordan doe"]').getByText("★", { exact: true })
    ).toBeVisible();

    // zolan 只在本单**之后**去过 locbl —— 拿未来倒推现在，不算
    await expect(
      panel.locator('[data-resource-name="zolan"]').getByText("★", { exact: true })
    ).toHaveCount(0);
  });
});

test.describe("删单", () => {
  // 2026-10-20 线上抓到：点「删除这单」→ 色块当场藏掉、看着删了，一刷新又回来。
  // 删除按钮先 router.push 退出分配态、紧跟着调 Server Action，Action 被 Next 的路由队列丢了，
  // 删除请求根本没发到服务器。界面上什么都不报 —— 只有刷新一下才看得出来，所以这条测试要刷新
  test("删掉的单子刷新之后不会回来", async ({ page }) => {
    await gotoOverview(page);
    await page.locator('a[data-order-id="ord-doomed"]').first().click();
    const deleted = page.waitForResponse(
      (r) => r.request().method() === "POST" && !!r.request().headers()["next-action"]
    );
    // 确认做在按钮上（不用原生弹窗，Claude 自带的浏览器会把它当「取消」）：点一下变红，再点一下才删
    let dialogs = 0;
    page.on("dialog", (d) => (dialogs++, d.dismiss()));
    await page.getByText("删除这单").click();
    await page.getByText("再点一下确认删除").click();
    await deleted;
    expect(dialogs).toBe(0);
    await gotoOverview(page);
    await expect(page.locator('[data-order-id="ord-doomed"]')).toHaveCount(0);
  });
});

test.describe("按住色块拖到别的日子", () => {
  const editor = (page: Page, id: string) => page.locator(`[data-assign-editor="${id}"]`);
  const seg = (page: Page, id: string) => page.locator(`a[data-order-id="${id}"][data-edit-seg]`);
  const addDays = (iso: string, n: number) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };

  /** 按住这一单的色块，拖到 toDay 那一列（纵坐标不变）松手 */
  async function dragTo(page: Page, id: string, toDay: string) {
    // 日历默认滚到今天那一列，这一单可能在屏幕外：先把它滚到靠左的地方，右边留出落点
    await seg(page, id).evaluate((el) => {
      const sc = el.closest(".cal-scroll") as HTMLElement | null;
      if (!sc) return;
      sc.scrollLeft += el.getBoundingClientRect().left - sc.getBoundingClientRect().left - 300;
      sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 100;
    });
    const b = (await seg(page, id).boundingBox())!;
    const cell = (await page.locator(`[data-band-grid] > [data-day="${toDay}"]`).first().boundingBox())!;
    const y = b.y + b.height / 2;
    await page.mouse.move(b.x + 10, y);
    await page.mouse.down();
    // 落在目标格子靠左那一点：离拿起的地方近，不会被页面右边那一栏盖住（测试的视口是 1280 宽）
    await page.mouse.move(cell.x + 10, y, { steps: 8 });
    await page.mouse.up();
  }

  test("拖过去：整单挪到那一天，不进分配态；再拖回来", async ({ page }) => {
    await gotoOverview(page);
    const from = (await seg(page, SHORT_NAME).getAttribute("data-order-start"))!;
    const to = addDays(from, 2);
    const bodies: any[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/admin/overview/move")) bodies.push(r.postDataJSON());
    });
    // 后台存故意拖 2 秒：「当场」要证明的是**不等**存完、不等刷新（跟退出分配态那条一个道理）
    await page.route("**/admin/overview/move", async (r) => {
      await new Promise((res) => setTimeout(res, 2000));
      await r.continue();
    });
    await dragTo(page, SHORT_NAME, to);
    // 当场：新位置已经画上了（嵌在落点那一列），原来那块藏起来了
    const landed = page.locator("[data-band-grid] > [data-move-landed]");
    await expect(landed).toHaveCount(1, { timeout: 500 });
    const landedX = (await landed.boundingBox())!.x;
    const toX = (await page.locator(`[data-band-grid] > [data-day="${to}"]`).first().boundingBox())!.x;
    expect(Math.abs(landedX - toX)).toBeLessThan(2);
    expect(await seg(page, SHORT_NAME).evaluate((el) => getComputedStyle(el).visibility)).toBe("hidden");
    // 存完、服务端那次渲染到了：真色块在新位置，clone 撤掉
    await expect(seg(page, SHORT_NAME)).toHaveAttribute("data-order-start", to, { timeout: 10000 });
    await expect(landed).toHaveCount(0);
    expect(await seg(page, SHORT_NAME).evaluate((el) => getComputedStyle(el).visibility)).toBe("visible");
    await page.unroute("**/admin/overview/move");
    expect(bodies).toEqual([{ order_id: SHORT_NAME, from_day: from, to_day: to }]);
    // 松手后浏览器补的那个 click 被吞掉了：没进分配态
    await expect(editor(page, SHORT_NAME)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get("assign")).toBeNull();
    // 影子撤干净了，原来那几段也不再是淡的
    await expect(page.locator("[data-move-ghost]")).toHaveCount(0);
    expect(await seg(page, SHORT_NAME).evaluate((el) => getComputedStyle(el).opacity)).toBe("1");

    // 拖回去，别影响后面的测试
    await dragTo(page, SHORT_NAME, from);
    await expect(seg(page, SHORT_NAME)).toHaveAttribute("data-order-start", from);
  });

  test("**松手还落在原来那块上**（多天的单挪一天）：浏览器补的 click 吞掉，不进分配态", async ({ page }) => {
    await gotoOverview(page);
    // 主角那单两天：从第一天拿起、放到第二天，指针一直在原色块上 ——
    // 松手那下 click 落在这个链接上，不吞的话就进了分配态
    const from = (await seg(page, MAIN).getAttribute("data-order-start"))!;
    // 服务端结果无所谓（资源撞不撞别单不是这条要验的），固定回一个成功的空响应，库不动
    await page.route("**/admin/overview/move", (r) =>
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, at: 0 }) })
    );
    await dragTo(page, MAIN, addDays(from, 1));
    await page.waitForTimeout(300);
    await expect(editor(page, MAIN)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get("assign")).toBeNull();
  });

  test("按下没怎么动就松开：还是一次点击，进分配态，不发挪日期的请求", async ({ page }) => {
    await gotoOverview(page);
    let moved = 0;
    page.on("request", (r) => r.url().includes("/admin/overview/move") && moved++);
    await seg(page, SHORT_NAME).scrollIntoViewIfNeeded();
    const b = (await seg(page, SHORT_NAME).boundingBox())!;
    await page.mouse.move(b.x + 10, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 12, b.y + b.height / 2); // 2px，不到拖拽门槛
    await page.mouse.up();
    await editor(page, SHORT_NAME).waitFor();
    expect(moved).toBe(0);
  });

  test("服务端拒了：撤回原位，红条说出原因", async ({ page }) => {
    await gotoOverview(page);
    await page.route("**/admin/overview/move", (r) =>
      r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "sara lee 在 某天 已经配给别的订单了" }) })
    );
    const from = (await seg(page, SHORT_NAME).getAttribute("data-order-start"))!;
    await dragTo(page, SHORT_NAME, addDays(from, 2));
    await expect(page.getByText("sara lee 在 某天 已经配给别的订单了")).toBeVisible();
    await expect(page.locator("[data-move-ghost]")).toHaveCount(0);
    // 当场画的那块撤掉，原来那块回来
    await expect(page.locator("[data-move-landed]")).toHaveCount(0);
    await expect(seg(page, SHORT_NAME)).toHaveAttribute("data-order-start", from);
    expect(await seg(page, SHORT_NAME).evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    expect(await seg(page, SHORT_NAME).evaluate((el) => getComputedStyle(el).visibility)).toBe("visible");
  });
});

// 放在最后：这条真往假库里建了一单，排在前面的话后面几条量位置的测试会多出一个色块
test.describe("复制 / 粘贴一单（像 Excel）", () => {
  test("点一单 Ctrl+C 画虚线；鼠标停在空格子上 Ctrl+V：同一个客人贴到那一天，进新单的分配态", async ({ page }) => {
    await gotoOverview(page);
    const src = page.locator(`a[data-order-id="${SHORT_NAME}"][data-edit-seg]`);
    await src.scrollIntoViewIfNeeded();
    await src.click();
    const editor = page.locator(`[data-assign-editor="${SHORT_NAME}"]`);
    await editor.waitFor();
    const name = (await src.getAttribute("title")) ?? "";

    // 光标在输入框里时 Ctrl+C 是复制文字，不抢
    await editor.locator("input:not([type=hidden])").first().focus();
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("INPUT");
    await page.keyboard.press("Control+c");
    expect(await editor.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("dashed");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    await page.keyboard.press("Control+c");
    await expect.poll(() => editor.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("dashed");

    // 鼠标挪到这一带最下面的空泳道，不点，直接 Ctrl+V
    const grid = page.locator("[data-new-order-grid]").first();
    const box = (await grid.boundingBox())!;
    const vw = page.viewportSize()!.width;
    await page.mouse.move((Math.max(box.x, 0) + Math.min(box.x + box.width, vw)) / 2, box.y + box.height - 20);
    const res = page.waitForResponse((r) => r.url().includes("/admin/overview/paste-order"));
    await page.keyboard.press("Control+v");
    const r = await res;
    expect(r.status()).toBe(200);
    const sent = r.request().postDataJSON();
    expect(sent.from_order_id).toBe(SHORT_NAME);
    const { id } = await r.json();

    // 贴出来的新单：贴到的那天开头、同一个客人，直接是它的分配态（改个地点就行）
    const pasted = page.locator(`a[data-order-id="${id}"][data-edit-seg]`).first();
    await expect(pasted).toHaveAttribute("data-order-start", sent.start, { timeout: 10000 });
    await expect(page.locator(`[data-assign-editor="${id}"]`)).toHaveCount(1);
    expect(await pasted.getAttribute("title")).toBe(name);

    // 贴完复制就放下了：原来那单的虚线没了（2026-11-17 用户要的，不像 Excel 那样一直留着）
    await expect.poll(() => src.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("dashed");

    // 贴出来的这单当场就能删（2026-11-17 线上抓到：贴完直接点「删除这单」，请求没发出去）
    const deleted = page.waitForResponse(
      (r) => r.request().method() === "POST" && !!r.request().headers()["next-action"],
      { timeout: 10000 }
    );
    await page.getByText("删除这单").click();
    await page.getByText("再点一下确认删除").click();
    await deleted;
    await gotoOverview(page);
    await expect(page.locator(`[data-order-id="${id}"]`)).toHaveCount(0);
  });
  test("Ctrl+X 剪切、Ctrl+V 贴：这一单整个挪到那一天（不是多一单），剪切的虚线撤掉", async ({ page }) => {
    await gotoOverview(page);
    const src = page.locator(`a[data-order-id="${SHORT_NAME}"][data-edit-seg]`).first();
    await src.scrollIntoViewIfNeeded();
    await src.click();
    await page.locator(`[data-assign-editor="${SHORT_NAME}"]`).waitFor();
    const count = await page.locator("a[data-order-id][data-edit-seg]").count();

    await page.keyboard.press("Control+x");
    await expect.poll(() => src.evaluate((el) => getComputedStyle(el).opacity)).toBe("0.5");

    const grid = page.locator("[data-new-order-grid]").first();
    const box = (await grid.boundingBox())!;
    const vw = page.viewportSize()!.width;
    await page.mouse.move((Math.max(box.x, 0) + Math.min(box.x + box.width, vw)) / 2, box.y + box.height - 20);
    const res = page.waitForResponse((r) => r.url().includes("/admin/overview/move"));
    await page.keyboard.press("Control+v");
    const r = await res;
    expect(r.status()).toBe(200);
    const sent = r.request().postDataJSON();
    expect(sent.order_id).toBe(SHORT_NAME);

    await expect(src).toHaveAttribute("data-order-start", sent.to_day, { timeout: 10000 });
    await expect(page.locator("a[data-order-id][data-edit-seg]")).toHaveCount(count);
    await expect.poll(() => src.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("dashed");
    expect(await src.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  });
});

// 实时更新（迁移 0035 + useLiveRaw.ts）：别人改了，这边不刷新、只拉那一单就变。
// 测试里没有真的 Realtime：「别人」用一个独立的请求改库（不经过这个页面），
// 再在页面上发一条模拟的广播（E2E 构建里 useLiveRaw 听的是 window 事件）
test.describe("实时更新", () => {
  test("别人写了日期备注：广播一到，日期条上就有了，不用刷新", async ({ page }) => {
    await gotoOverview(page);
    const header = page.locator("[data-day]").nth(3);
    const day = (await header.getAttribute("data-day"))!;
    const note = header.locator(".day-note, .day-note-empty");
    await expect(note).toHaveText("");

    const fire = (id: number) =>
      page.evaluate(
        ([id, day]) =>
          window.dispatchEvent(
            new CustomEvent("overview-live-test", { detail: { id, t: "day_notes", row: day, op: "update" } })
          ),
        [id, day] as const
      );

    // 「另一个管理员」写了这天的备注
    const saved = await page.request.post("/admin/overview/day-note", { data: { day, note: "10am交接" } });
    expect(saved.ok()).toBe(true);
    await fire(101);
    // DayNote 原来只拿 note 当初值，推过来的新值被自己那份 state 挡住，非得整页刷新
    await expect(note).toHaveText("10am交接", { timeout: 5000 });

    // 清掉，别影响别的测试
    await page.request.post("/admin/overview/day-note", { data: { day, note: "" } });
    await fire(102);
    await expect(note).toHaveText("", { timeout: 5000 });
  });

  test("日期备注：中文输入法选字时按的回车不算保存", async ({ page }) => {
    await gotoOverview(page);
    const header = page.locator("[data-day]").nth(4);
    await header.locator(".day-note-empty").click();
    const input = header.locator("input");
    await input.fill("abc");
    const posts: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/admin/overview/day-note")) posts.push(r.postData() ?? "");
    });
    // 输入法上屏那一下：Chrome 是 isComposing，Safari 是 keyCode 229
    await input.evaluate((el) => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }));
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true }));
    });
    await page.waitForTimeout(300);
    await expect(input).toBeVisible();
    expect(posts).toEqual([]);
    // Esc 撤销，不留东西
    await input.press("Escape");
    await expect(input).toHaveCount(0);
  });

  test("分配态：中文输入法上屏的回车，浮动条备注框和编辑框里都不存、不退出（app/ImeEnterGuard.tsx）", async ({ page }) => {
    await gotoOverview(page);
    await page.locator(`a[data-order-id="${SHORT_NAME}"][data-edit-seg]`).first().click();
    const editor = page.locator(`[data-assign-editor="${SHORT_NAME}"]`);
    await editor.waitFor();
    const saves: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/admin/overview/save-field")) saves.push(r.postData() ?? "");
    });

    // 1. 编辑框里的名字：回车本来是提交表单 = 存了退出。Safari 上屏时 keydown 之后浏览器还会自己提交一次，
    //    造出来的 keydown 不带默认行为，所以紧跟着手动 requestSubmit 模拟那一下
    const name = editor.locator('input[name="customer_name"]');
    await name.fill("拼音abc");
    await name.evaluate((el: HTMLInputElement) => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, isComposing: false, bubbles: true, cancelable: true }));
      el.form!.requestSubmit();
    });
    await page.waitForTimeout(400);
    await expect(editor).toHaveCount(1);
    await expect(name).toHaveValue("拼音abc");
    expect(saves).toEqual([]);

    // 2. 浮动条上的备注框（这单没备注才有它）：回车本来是「存 + 失焦」。放在后面测：
    //    它失焦就会存（设计如此），先测它再去点名字框，会存一次、编辑框重挂
    const note = page.locator('[data-assign-bar] input[name="note"], input[name="note"][placeholder="备注"]').first();
    await note.fill("abc");
    await note.evaluate((el) => {
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, isComposing: true, bubbles: true, cancelable: true }));
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, isComposing: false, bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(300);
    await expect(note).toBeFocused();
    await expect(note).toHaveValue("abc");
    expect(saves).toEqual([]);

    // 普通回车照旧：备注框回车 = 存
    const saved = page.waitForRequest((r) => r.url().includes("/admin/overview/save-field"));
    await note.press("Enter");
    expect(JSON.parse((await saved).postData() ?? "{}")).toMatchObject({ note: "abc" });
    // 改回去
    await page.request.post("/admin/overview/save-field", { data: { order_id: SHORT_NAME, note: "" } });
  });

  test("别人挪了一单：广播一到，这一单就挪过去了，不整页重新渲染", async ({ page }) => {
    await gotoOverview(page);
    const seg = page.locator(`a[data-order-id="${SHORT_NAME}"][data-edit-seg]`).first();
    const from = (await seg.getAttribute("data-order-start"))!;
    const d = new Date(`${from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    const to = d.toISOString().slice(0, 10);

    // 「另一个管理员」挪了这一单
    const moved = await page.request.post("/admin/overview/move", {
      data: { order_id: SHORT_NAME, from_day: from, to_day: to },
    });
    expect(moved.ok()).toBe(true);
    // 还没收到广播：这边照旧是老样子
    await expect(seg).toHaveAttribute("data-order-start", from);

    const rsc: string[] = [];
    const rows: string[] = [];
    page.on("request", (r) => {
      // 只看排期总览自己的整页数据请求（侧边栏「对外页面」的链接会自己预取 /provider，跟这个无关）
      if (isPageDataRequest(r)) rsc.push(r.url());
      if (r.url().includes("/admin/overview/rows")) rows.push(r.url());
    });
    await page.evaluate(
      (id) =>
        window.dispatchEvent(
          new CustomEvent("overview-live-test", { detail: { id: 1, t: "orders", row: id, op: "update" } })
        ),
      SHORT_NAME
    );
    await expect(seg).toHaveAttribute("data-order-start", to, { timeout: 5000 });
    expect(rows).toHaveLength(1);
    expect(rsc).toEqual([]);

    // 挪回去，别影响别的测试
    await page.request.post("/admin/overview/move", { data: { order_id: SHORT_NAME, from_day: to, to_day: from } });
    await page.evaluate(
      (id) =>
        window.dispatchEvent(
          new CustomEvent("overview-live-test", { detail: { id: 2, t: "orders", row: id, op: "update" } })
        ),
      SHORT_NAME
    );
    await expect(seg).toHaveAttribute("data-order-start", from, { timeout: 5000 });
  });

  test("**自己改完退出：不整页重新渲染，只拉这一单**，色块是新值", async ({ page }) => {
    await gotoOverview(page);
    const seg = page.locator(`a[data-order-id="${SHORT_NAME}"][data-edit-seg]`).first();
    await seg.click();
    const editor = page.locator(`[data-assign-editor="${SHORT_NAME}"]`);
    await editor.waitFor();
    const rsc: string[] = [];
    const rows: string[] = [];
    page.on("request", (r) => {
      if (isPageDataRequest(r)) rsc.push(r.url());
      if (r.url().includes("/admin/overview/rows")) rows.push(r.postData() ?? "");
    });
    const saved = page.waitForResponse((r) => r.url().includes("/admin/overview/save-field"));
    await editor.locator('input[name="location"]').fill("local");
    await clickBlank(page); // 空白处 = 退出并存
    await saved;
    await expect(seg).toContainText("local");
    await expect.poll(() => rows.length, { timeout: 5000 }).toBeGreaterThan(0);
    expect(JSON.parse(rows[0]).orders).toEqual([SHORT_NAME]);
    await page.waitForTimeout(800);
    expect(rsc).toEqual([]);

    // 改回去
    await page.request.post("/admin/overview/save-field", { data: { order_id: SHORT_NAME, location: "locbm" } });
  });

  test("**拖空白建单不整页重新渲染**：只拉新的那一单，建完直接是它的分配态", async ({ page }) => {
    await gotoOverview(page);
    const rsc: string[] = [];
    page.on("request", (r) => {
      if (isPageDataRequest(r)) rsc.push(r.url());
    });
    const grid = page.locator("[data-new-order-grid]").first();
    const box = (await grid.boundingBox())!;
    const vw = page.viewportSize()!.width;
    await page.mouse.dblclick((Math.max(box.x, 0) + Math.min(box.x + box.width, vw)) / 2, box.y + box.height - 20);
    const popup = page.locator('[data-new-order-popup="true"]');
    await popup.waitFor();
    await popup.locator('input[placeholder="客人昵称"]').fill("新客人e2e");
    const created = page.waitForResponse((r) => r.url().includes("/admin/overview/create-order"));
    await popup.getByRole("button", { name: "创建" }).click();
    const res = await created;
    expect(res.status()).toBe(200);
    const { id } = await res.json();
    await expect(page.locator(`[data-assign-editor="${id}"]`)).toHaveCount(1, { timeout: 10000 });
    expect(new URL(page.url()).searchParams.get("assign")).toBe(id);
    expect(rsc).toEqual([]);
  });

  test("正在编辑的那一单先不动（刚打的字不能没了），退出编辑后再合进来", async ({ page }) => {
    await gotoOverview(page);
    const seg = page.locator(`a[data-order-id="${SHORT_NAME}"][data-edit-seg]`).first();
    await seg.click();
    const editor = page.locator(`[data-assign-editor="${SHORT_NAME}"]`);
    await editor.waitFor();
    const input = editor.locator("input:not([type=hidden])").first();
    await input.fill("正在打字");

    // 「另一个管理员」改了这一单的地点 —— 地点在编辑框的 key 里，合进来编辑框就重挂、刚打的字没了
    const saved = await page.request.post("/admin/overview/save-field", {
      data: { order_id: SHORT_NAME, location: "local" },
    });
    expect(saved.ok()).toBe(true);
    const fire = (id: number) =>
      page.evaluate(
        ([oid, n]) =>
          window.dispatchEvent(
            new CustomEvent("overview-live-test", { detail: { id: n, t: "orders", row: oid, op: "update" } })
          ),
        [SHORT_NAME, id] as const
      );
    await fire(3);
    await page.waitForTimeout(1000);
    // 编辑框还在、字还在
    await expect(input).toHaveValue("正在打字");

    // Esc 不存退出：这时候才把别人改的合进来
    await page.keyboard.press("Escape");
    await expect(seg).toContainText("local", { timeout: 5000 });

    await page.request.post("/admin/overview/save-field", { data: { order_id: SHORT_NAME, location: "locbm" } });
    await fire(4);
    await expect(seg).toContainText("locbm", { timeout: 5000 });
  });
});

test("资源清单：收起筛选后清单跟着长高，底下不留空", async ({ page }) => {
  // 先让筛选是展开的（默认收起）
  await page.context().addCookies([{ name: "resource_filters_collapsed", value: "0", url: E2E_BASE }]);
  await gotoOverview(page);
  const list = page.locator(".panel-scroll");
  // 清单的 maxHeight 应该正好撑到视口底下 10px 处
  const gap = () =>
    list.evaluate((el) => {
      const max = parseFloat((el as HTMLElement).style.maxHeight);
      return Math.round(window.innerHeight - 10 - (el.getBoundingClientRect().top + max));
    });
  await expect.poll(gap).toBe(0);
  // exact：标题行那个开关叫「收起筛选和图例」，不精确匹配会两个都对上
  await page.getByTitle("收起筛选", { exact: true }).click();
  await expect(page.getByTitle("展开筛选", { exact: true })).toBeVisible();
  // 之前：整页高度没变 → 没重算 → maxHeight 停在展开时的矮值，底下空一截（gap ≈ 筛选表单的高度）
  await expect.poll(gap).toBe(0);
});

// 日历一直长到窗口底下，像 Google Sheet（2026-11-26 用户要的）。这件事栽过好几回：
// 上面那一坨变矮了（收起筛选、报错消失…）没人叫日历重算，底下白空一截。
// 重算时机统一在 fillViewport.ts，这里把会变的情况挨个走一遍，每一步都量底边
test("排期总览：日历底边一直贴着窗口底，收起 / 展开筛选、改窗口大小都不留空", async ({ page }) => {
  await gotoOverview(page);
  const gap = () =>
    page.locator(".cal-scroll").evaluate((el) => Math.round(window.innerHeight - el.getBoundingClientRect().bottom));
  // 底下只留 FILL_BOTTOM_GAP（10）那点
  await expect.poll(gap).toBe(10);

  // 标题旁「筛选」：统计 / 筛选 / 图例一起收起来，日历往上挪 —— 得跟着长高
  await page.getByTitle("收起筛选和图例").click();
  await expect(page.getByTitle("展开筛选和图例")).toBeVisible();
  await expect.poll(gap).toBe(10);
  await page.getByTitle("展开筛选和图例").click();
  await expect.poll(gap).toBe(10);

  await page.setViewportSize({ width: 1600, height: 700 });
  await expect.poll(gap).toBe(10);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await expect.poll(gap).toBe(10);
});

// 停在日期格上浮出这一天的小结（DayHoverCard，算法在 lib/daySummary.ts 有单测）。
// 这里只盯「停上去出来、挪开就没」：挂在 document 上的代理认的是 [data-band-grid] > [data-day]，
// 日期格的结构一改就悄悄不出了
test("停在日期格上浮出这一天的小结，挪开就收起", async ({ page }) => {
  await gotoOverview(page);
  // 挑屏幕上看得见的那格：第一格在左边滚出去了，hover 前 Playwright 会先滚过去，
  // 滚动本身会把资源收起（日历一滚位置就不对了，故意的）
  const cell = page.locator("[data-band-grid] > [data-day]:not([data-today])").filter({ visible: true }).nth(2);
  const day = (await cell.getAttribute("data-day"))!;
  await cell.hover();
  const card = page.locator(`[data-day-card="${day}"]`);
  await expect(card).toBeVisible();
  await expect(card).toContainText("这天在滑");
  await expect(card).toContainText("本季");
  await page.mouse.move(5, 5);
  await expect(card).toHaveCount(0);
});

// 浮层里每行底下的「去年同期」：去年的单是停上来才去 last-year 路由拿的（一次只读一季）。
// 路由拦下来塞一单「去年同期那天」的（算法在 lib/daySummary.ts 有单测），这里只盯接线：
// 拿回来真的画上了、取消的没算、跌了标红、同一季只拿一次
test("日子浮层：去年同期按周几对齐，拿回来画在每行底下，涨跌带颜色", async ({ page }) => {
  let asked = 0;
  await page.route("**/admin/overview/last-year?**", async (route) => {
    asked += 1;
    const day = new URL(route.request().url()).searchParams.get("season");
    expect(day).toMatch(/^\d{2}-\d{2}-(na|au)$/);
    await route.fulfill({ json: { orders: lastYearOrders } });
  });
  let lastYearOrders: object[] = [];
  await gotoOverview(page);
  const cell = page.locator("[data-band-grid] > [data-day]:not([data-today])").filter({ visible: true }).nth(2);
  const day = (await cell.getAttribute("data-day"))!;
  // 去年同期那天一单 $100,000 —— 今年怎么都比它少，「这天」那行一定是跌
  lastYearOrders = [
    { demand_days: [sameDayLastYear(day)], amount: 100000, status: "created", male_count: 1, female_count: 0, location: null, admin_id: null },
    // 取消的不算，跟今年一个口径
    { demand_days: [sameDayLastYear(day)], amount: 5, status: "cancelled", male_count: 9, female_count: 9, location: null, admin_id: null },
  ];
  await cell.hover();
  const card = page.locator(`[data-day-card="${day}"]`);
  // 灰字那几行不带「去年」两个字（2026-12-02），在 [data-last-year] 里找
  const last = card.locator("[data-last-year]");
  await expect(last.filter({ hasText: "1 单 · $100,000" }).first()).toBeAttached();
  await expect(last.filter({ hasText: "男 1 女 0" })).toHaveCount(1);
  await expect(card).not.toContainText("去年 1 单");
  await expect(card.locator('[data-delta="down"]').first()).toBeVisible();
  // 跌是红的：颜色走 --danger，不是写死的
  const color = await card.locator('[data-delta="down"]').first().evaluate((el) => el.getAttribute("style") ?? "");
  expect(color).toContain("var(--danger)");
  // 同一季再停一个日子不再去拿
  await page.mouse.move(5, 5);
  await page.locator("[data-band-grid] > [data-day]:not([data-today])").filter({ visible: true }).nth(3).hover();
  await expect(page.locator("[data-day-card]")).toBeVisible();
  expect(asked).toBe(1);
});

// 资源清单的「搜物主姓名」：排期总览是当场筛的，React 的 onChange 每敲一个字都提交一次。
// 框原来拿 q 当 key，敲下第一个字 q 就变、React 换了个新框，焦点没了，后面的字打不进去（2026-11-30）
test("资源清单搜物主姓名：一个字一个字敲，焦点不丢、字都留着", async ({ page }) => {
  await page.context().addCookies([{ name: "resource_filters_collapsed", value: "0", url: E2E_BASE }]);
  await gotoOverview(page);
  const box = page.locator('input[name="q"]');
  await box.click();
  await page.keyboard.type("sal", { delay: 80 });
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("sal");
  await expect(page).toHaveURL(/[?&]q=sal(&|$)/);
  // 框不再跟着 q 换掉了，外面清了筛选还得跟着空（不然框里留着 sal、清单却是全的）
  await page.getByRole("link", { name: "清除", exact: true }).first().click();
  await expect(page).not.toHaveURL(/[?&]q=/);
  await expect(box).toHaveValue("");
});

// 左边资源栏收起时点一单：分配候选浮在这单旁边，点一下就配上（2026-12-11 用户要的）
test.describe("资源栏收起时的分配小栏", () => {
  test("收起时点一单：旁边出小栏，点一个资源就配上；配齐了小栏收掉", async ({ page }) => {
    await page.context().addCookies([{ name: "resource_panel_collapsed", value: "1", url: E2E_BASE }]);
    await gotoOverview(page);
    await page.locator(`a[data-order-id="${MAIN}"]`).first().click();
    const pop = page.locator(`[data-quick-assign="${MAIN}"]`);
    await expect(pop).toBeVisible();
    // 贴在编辑框旁边，不压在它身上
    const ed = (await page.locator(`[data-assign-editor="${MAIN}"]`).boundingBox())!;
    const box = (await pop.boundingBox())!;
    expect(box.x >= ed.x + ed.width || box.x + box.width <= ed.x).toBe(true);
    // 主角缺一张男资源：jordan 是候选、带推荐星；女资源配齐了，sara 不出现
    const jordan = pop.locator('[data-quick-candidate="jordan doe"]');
    await expect(jordan).toContainText("★");
    await expect(pop.locator('[data-quick-candidate="sara lee"]')).toHaveCount(0);
    // 每个资源底下是它的线路（之前去过哪儿）：jordan 之前那单去的 locbn
    await expect(jordan.locator("[data-quick-trace]")).toContainText("locbn");
    // 有星的在前：jordan（★）排在 zolan（没星）前面；没有搜索框（2026-12-11 用户让去掉）
    await expect(pop.locator("[data-quick-candidate]")).toHaveText([/jordan doe/, /zolan/]);
    await expect(pop.locator("input")).toHaveCount(0);
    // 点小栏里的东西不算「点到外面」，分配态还在
    await pop.getByText("分配", { exact: true }).click();
    await expect(page.locator(`[data-assign-editor="${MAIN}"]`)).toBeVisible();
    try {
      await jordan.click();
      // 男女都配齐了 → 小栏没事可做，收掉；编辑框还在（接着能改别的）
      await expect(pop).toHaveCount(0);
      await expect(page.locator(`[data-assign-editor="${MAIN}"]`)).toBeVisible();
    } finally {
      // 内存假库是各条测试共用的：撤回去，别让后面的测试看到 jordan 已经配上了
      await page.request.post(`${E2E_BASE}/admin/overview/assign`, {
        data: { order_id: MAIN, resource_id: "s-male", op: "remove" },
      });
    }
  });

  test("资源栏展开着就不出小栏（左边清单已经在了）", async ({ page }) => {
    await page.context().addCookies([{ name: "resource_panel_collapsed", value: "0", url: E2E_BASE }]);
    await gotoOverview(page);
    await page.locator(`a[data-order-id="${MAIN}"]`).first().click();
    await expect(page.locator(`[data-assign-editor="${MAIN}"]`)).toBeVisible();
    await expect(page.locator("[data-quick-assign]")).toHaveCount(0);
  });
});
