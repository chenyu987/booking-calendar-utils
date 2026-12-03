// 持有人信息文档（Google Doc）：点配好的资源名字 → 复制这个人那一段。
//
// **持有人的生日、地址、账号密码不进我们的库**，只在这份 Doc 里，用户在 Doc 里改和管。
// 服务端每次当场去读（app/admin/holder-info/route.ts），切出这个人那一段交给浏览器复制，
// 不存、不缓存、不打日志。这个文件是纯逻辑：从导出的纯文本里按人切段、按名字找人。
//
// 文档的排法（2026-12-03 看的）：每个人从一行 `Name: xxx` 开始，到下一行 `Name:` 前面结束，
// 没有分隔线。只复制，不打开文档（2026-12-03 用户说的）。
//
// **Beta 的单不给账号密码**（2026-12-03 用户定的）：文档里的「Account & Password」是 Alpha App 的登录，
// Beta 的单用不上，给出去白白多泄露一份。从那一行起到这个人那一段结束整个去掉（密码跟它之间常隔着空行，
// 按「到下一个空行为止」会漏掉密码）。是不是 Beta 看 accountHidden()。

/**
 * 持有人信息文档（真的那份）。共享给了 Cloud Run 的服务账号「查看者」（lib/googleAccessToken.ts）——
 * 换文档要做两件事：新文档同样共享给它，再改这里
 */
export const HOLDER_DOC_ID = "1tT8TKpDufcnN-kGe_H6VO24CfN3yFO6jvFF4bAQsF6w";

import { requiredItem } from "./locations";

export type HolderEntry = {
  /** `Name:` 后面写的名字，原样（只去两头空白） */
  name: string;
  /** 这个人整段，`Name:` 那行开始，去掉末尾空行 */
  text: string;
};

const NAME_LINE = /^\s*Name\s*:\s*(.*)$/i;

/**
 * 文档导出的纯文本（Drive files.export，text/plain）→ 一个人一段。
 * 不用 Docs API 的 documents.get：那个带着全部格式，这份文档 1.3MB、读一次 8~9 秒；
 * 纯文本 130KB，快三秒。导出的文本开头带 BOM、行尾是 \r\n，这里统一掉
 */
export function parseHolderDoc(raw: string): HolderEntry[] {
  const lines = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const out: HolderEntry[] = [];
  let cur: { name: string; lines: string[] } | null = null;
  const flush = () => {
    if (!cur) return;
    const lines = [...cur.lines];
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (cur.name) out.push({ name: cur.name, text: lines.join("\n") });
  };
  for (const t of lines) {
    const m = NAME_LINE.exec(t);
    if (m) {
      flush();
      cur = { name: m[1].trim(), lines: [t] };
    } else if (cur) {
      cur.lines.push(t);
    }
  }
  flush();
  return out;
}

/** 认名字：只去两头空白、中间多个空白算一个、不分大小写。别的（去姓、拼音近似）一概不猜 */
export function normHolderName(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

export type HolderMatch =
  | { ok: true; entry: HolderEntry }
  | { ok: false; reason: string };

const BETA_MARK = /Item\s*Holder\s*Number/i;

/** 这一段是不是 Beta 资源的：写了「Item Holder Number」的就是，别的都是 Alpha（2026-12-03 用户说的） */
export function isBetaEntry(e: HolderEntry): boolean {
  return BETA_MARK.test(e.text);
}

/**
 * 按持有人姓名找那一段。**对不上或对上好几个都不给**：复制错一个人，
 * 账号密码就发给了别的客户 —— 宁可不复制。
 *
 * 唯一的例外：同一个人 Beta、Alpha 两个资源都有，文档里就是同名两份，一份带「Item Holder Number」（Beta）、
 * 一份不带（Alpha）。给了 beta（这一单是不是 Beta，见 accountHidden）就按它在两份里挑；挑完还不是正好一份照样不给
 */
export function findHolderEntry(
  entries: HolderEntry[],
  holderName: string | null | undefined,
  beta?: boolean,
): HolderMatch {
  const want = normHolderName(holderName ?? "");
  if (!want) return { ok: false, reason: "这个资源没填持有人姓名" };
  const hits = entries.filter((e) => normHolderName(e.name) === want);
  if (hits.length === 1) return { ok: true, entry: hits[0] };
  if (hits.length === 0) return { ok: false, reason: `文档里没找到「${holderName!.trim()}」` };
  if (beta !== undefined) {
    const picked = hits.filter((e) => isBetaEntry(e) === beta);
    if (picked.length === 1) return { ok: true, entry: picked[0] };
  }
  return {
    ok: false,
    reason: `文档里有 ${hits.length} 个「${holderName!.trim()}」，分不出用哪份（Beta 那份要写 Item Holder Number），没复制`,
  };
}

/** 一单配的一个资源：持有人姓名和性别（resources 上的） */
export type OrderHolderCard = { holder_name: string | null; holder_gender: string | null; item_type?: string | null };

/**
 * 一键复制一单所有人：男的在前、女的在后，各自编号，每个人那一段第一行前面加「男1: 」这样的标头，
 * 人和人之间空一行（2026-12-03 用户要的格式）。
 *
 * **有一个人对不上就整单不复制**，把哪几个对不上说出来：复制出半份，发给客户的时候
 * 很容易没发现少了一个人
 */
export function buildOrderHolderText(
  cards: OrderHolderCard[],
  entries: HolderEntry[],
  /** 这单的地点（Beta 的单去掉账号密码，见 accountHidden） */
  location: string | null = null,
): { ok: true; text: string; count: number } | { ok: false; reason: string } {
  if (cards.length === 0) return { ok: false, reason: "这单还没分配" };
  const rank = (g: string | null) => (g === "male" ? 0 : g === "female" ? 1 : 2);
  // sort 是稳定的：同性别的保持分配的先后
  const sorted = [...cards].sort((a, b) => rank(a.holder_gender) - rank(b.holder_gender));
  const seen: Record<string, number> = {};
  const parts: string[] = [];
  const misses: string[] = [];
  for (const c of sorted) {
    const g = c.holder_gender === "male" ? "男" : c.holder_gender === "female" ? "女" : "资源";
    seen[g] = (seen[g] ?? 0) + 1;
    const label = `${g}${seen[g]}`;
    const beta = accountHidden(location, c.item_type);
    const m = findHolderEntry(entries, c.holder_name, beta);
    if (!m.ok) misses.push(`${label}（${c.holder_name?.trim() || "没填名字"}）：${m.reason}`);
    else parts.push(`${label}: ${beta ? stripAccount(m.entry.text) : m.entry.text}`);
  }
  if (misses.length) return { ok: false, reason: `没复制 —— ${misses.join("；")}` };
  return { ok: true, text: parts.join("\n\n"), count: parts.length };
}

const ACCOUNT_LINE = /^\s*Account\s*&?\s*Password\s*:?/i;

/** 去掉「Account & Password」那一行和它后面的全部（见文件开头），再去掉末尾空行 */
export function stripAccount(text: string): string {
  const lines = text.split("\n");
  const i = lines.findIndex((l) => ACCOUNT_LINE.test(l));
  if (i < 0) return text;
  const kept = lines.slice(0, i);
  while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
  return kept.join("\n");
}

/**
 * 这一单算不算 Beta 的单（去不去账号密码、同名两份挑哪份都看它）：单子的地点是 Beta 的就算。地点认不出来（或者没填）就看这个资源的类型。
 * 两样都判断不了就照常给 —— 这时候多半是 Alpha 的单（库里几乎全是 alpha 资源）
 */
export function accountHidden(location: string | null | undefined, itemType: string | null | undefined): boolean {
  const need = requiredItem(location);
  if (need) return need === "beta";
  return itemType === "beta";
}
