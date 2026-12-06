import { normalizeLocation } from "./locations";

// 「复制付款信息」：发给客户让他付钱的那段话（没分配也能复制）（2026-12-06 用户要的）。
//
// **内容不写在代码里，从持有人信息那份 Google Doc 开头读**（跟持有人信息同一份文档、同一份内存缓存，
// lib/holderDocServer.ts）。文档开头一个银行一段：
//
//   Chase:                       ← 银行名，不复制（不给客人看是哪家银行）
//   请老板阅读注意事项 …          ← 从这一行开始复制
//   付款方式（付完截图 …）
//   venmo: …
//   zelle: …
//   zfb(按google汇率): …
//
// 「加拿大用CAD支付 Interac e-Transfer」那一行以下的几段（TD Bank / RBC）是加元的，**locaj 的单用这组**，
// 别的单用它上面那组。账号、手机号都在文档里改，改了下次点就是新的，代码不用动。
//
// 一段从「请老板」那行开始，到「付款方式」那几行后面的第一个空行为止（RBC 下面紧跟着一大堆随手记的笔记，
// 不能按「到下一个银行名」切）；没到那儿就碰上下一个银行名（`Xxx:` 独占一行）/ 加元那行也算完。
// 第一个持有人 `Name:` 之后不再找。
// 不是「请老板」开头的段（English Version、wx version 那些）不收。
//
// **一个客人固定一个账户**（2026-12-06 用户定的）：第一次给他复制时分一个，记在客人身上
// （customers.pay_usd / pay_cad，迁移 0037），以后他的哪一单都是这个，所有设备、所有管理员看到的一样。
// 新客人挑「现在用它的人最少」的那家，等于轮着给。选哪个的纯逻辑是 choosePayment。

export type PaymentGroup = "usd" | "cad";
export type PaymentBlock = { key: string; text: string };
export type PaymentBlocks = Record<PaymentGroup, PaymentBlock[]>;

const START = /^\s*请老板/;
const CAD_MARK = /加拿大用\s*CAD/i;
const HEADER = /^[A-Za-z][A-Za-z .&'-]*:\s*$/;
const NAME_LINE = /^\s*Name\s*:/i;
const PAY_LINE = /付款方式/;

/** 文档导出的纯文本 → 两组付款信息，各按文档里的先后排 */
export function parsePaymentBlocks(raw: string): PaymentBlocks {
  const lines = raw.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n");
  const out: PaymentBlocks = { usd: [], cad: [] };
  let group: PaymentGroup = "usd";
  let header = "";
  let cur: { key: string; lines: string[]; paid: boolean } | null = null;

  const flush = () => {
    if (!cur) return;
    const kept: string[] = [];
    for (const l of cur.lines.map((l) => l.trimEnd())) {
      // 连着的空行并成一个，开头结尾的空行去掉
      if (!l.trim() && (!kept.length || !kept[kept.length - 1].trim())) continue;
      kept.push(l);
    }
    while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
    // 同一组里银行名重了（文档里不该有）：后一个带上序号，别让两段共用一个 key
    let key = cur.key;
    for (let i = 2; out[group].some((b) => b.key === key); i++) key = `${cur.key}#${i}`;
    out[group].push({ key, text: kept.join("\n") });
    cur = null;
  };

  for (const l of lines) {
    if (NAME_LINE.test(l)) break; // 持有人开始了，付款信息在这之前
    if (CAD_MARK.test(l)) {
      flush();
      group = "cad";
      header = "";
      continue;
    }
    if (HEADER.test(l)) {
      flush();
      header = l.trim().replace(/:\s*$/, "").trim();
      continue;
    }
    if (START.test(l)) {
      flush();
      cur = { key: header || "?", lines: [l], paid: false };
      continue;
    }
    if (!cur) continue;
    if (cur.paid && !l.trim()) {
      flush();
      continue;
    }
    if (PAY_LINE.test(l)) cur.paid = true;
    cur.lines.push(l);
  }
  flush();
  return out;
}

/** 这一单用哪组：Akaad（locaj）用加元那组，别的都用美元那组 */
export function paymentGroup(location: string | null | undefined): PaymentGroup {
  return normalizeLocation(location)?.canonical === "locaj" ? "cad" : "usd";
}

/** 客人身上记这一组账户的那一列（迁移 0037） */
export const PAY_COLUMN = { usd: "pay_usd", cad: "pay_cad" } as const satisfies Record<PaymentGroup, string>;

/**
 * 给客人挑这一组用哪段付款信息。
 * - 他身上记过、而且文档里还有那段：还是它（一个客人永远一个账户）
 * - 没记过 / 那段从文档里删了、改名了：挑现在用它的客人最少的那家，一样少就按文档先后。
 *   这就是轮着给，只是不用另存一个计数器，数一下就有
 *
 * `inUse`：每家现在有几个客人在用（只数这一组的那一列）。返回 `isNew` = 要写回客人身上
 */
export function choosePayment(
  blocks: PaymentBlock[],
  current: string | null | undefined,
  inUse: Record<string, number>,
): { block: PaymentBlock; isNew: boolean } | null {
  if (!blocks.length) return null;
  const kept = current ? blocks.find((b) => b.key === current) : undefined;
  if (kept) return { block: kept, isNew: false };
  let best = blocks[0];
  for (const b of blocks) if ((inUse[b.key] ?? 0) < (inUse[best.key] ?? 0)) best = b;
  return { block: best, isNew: true };
}
