import { describe, expect, it } from "vitest";
import { choosePayment, parsePaymentBlocks, paymentGroup } from "./paymentInfo";

// 照文档开头的真实排法写的（账号是编的）：导出的纯文本带 BOM、\r\n、段落之间空行
const DOC = [
  "﻿Chase:",
  "请老板阅读注意事项 用完请务必logoff app",
  "",
  "",
  "付款方式（付完截图 请不要备注alpha item)",
  "venmo: aaa",
  "zelle:111",
  "",
  "",
  "Bank Of America:",
  "请老板阅读注意事项 用完请务必logoff app ",
  "",
  "付款方式（付完截图）",
  "请不要备注alpha item",
  "venmo: bbb",
  "",
  "Enlgish Version:",
  "Please have the members read these precautions pdf.",
  "Pay Method：",
  "venmo: ccc",
  "",
  "加拿大用CAD支付 Interac e-Transfer",
  "",
  "TD Bank:",
  "请老板阅读注意事项 务必把这些注意事项发给每个持有人看",
  "",
  "付款方式：",
  "Interac e-Transfer(按google汇率):td@example.com",
  "",
  "RBC:",
  "请老板阅读注意事项 务必把这些注意事项发给每个持有人看",
  "",
  "付款方式：",
  "Interac e-Transfer(按google汇率):rbc@example.com",
  "",
  "下面的修改灵感：",
  "1）随手记的笔记",
  "wx version:",
  "ð目前价格每人为两天50/day",
  "Name: Amy Li",
  "请老板 这行在持有人里面，不该被当成付款信息",
].join("\r\n");

describe("parsePaymentBlocks", () => {
  const b = parsePaymentBlocks(DOC);

  it("加元那行上面是美元组、下面是加元组，按文档先后", () => {
    expect(b.usd.map((x) => x.key)).toEqual(["Chase", "Bank Of America"]);
    expect(b.cad.map((x) => x.key)).toEqual(["TD Bank", "RBC"]);
  });

  it("从「请老板」开始复制，不带银行名；连着的空行并成一个", () => {
    expect(b.usd[0].text).toBe(
      "请老板阅读注意事项 用完请务必logoff app\n\n付款方式（付完截图 请不要备注alpha item)\nvenmo: aaa\nzelle:111",
    );
    expect(b.usd[1].text).not.toMatch(/Bank Of America/);
    expect(b.usd[1].text.endsWith("venmo: bbb")).toBe(true);
  });

  it("不是「请老板」开头的段（English Version）不收", () => {
    expect([...b.usd, ...b.cad].some((x) => x.text.includes("ccc"))).toBe(false);
  });

  it("最后一段在付款那几行后的空行处结束，不把下面的笔记带进去", () => {
    expect(b.cad[1].text).toBe("请老板阅读注意事项 务必把这些注意事项发给每个持有人看\n\n付款方式：\nInterac e-Transfer(按google汇率):rbc@example.com");
  });

  it("持有人开始以后不再找", () => {
    expect([...b.usd, ...b.cad].some((x) => x.text.includes("持有人里面"))).toBe(false);
  });
});

describe("paymentGroup", () => {
  it("locaj / akaad 用加元，别的用美元", () => {
    expect(paymentGroup("locaj")).toBe("cad");
    expect(paymentGroup("Akaad")).toBe("cad");
    expect(paymentGroup("locaa")).toBe("usd");
    expect(paymentGroup(null)).toBe("usd");
  });
});

describe("choosePayment", () => {
  const blocks = [
    { key: "A", text: "a" },
    { key: "B", text: "b" },
    { key: "C", text: "c" },
  ];

  it("客人记过、文档里也还有：还是它，不用写回", () => {
    expect(choosePayment(blocks, "C", { A: 0, B: 0, C: 9 })).toEqual({ block: blocks[2], isNew: false });
  });

  it("新客人：挑用的人最少的那家", () => {
    expect(choosePayment(blocks, null, { A: 3, B: 1, C: 2 })!.block.key).toBe("B");
  });

  it("一样少按文档先后；没人用的算 0", () => {
    expect(choosePayment(blocks, null, {})!.block.key).toBe("A");
    expect(choosePayment(blocks, null, { A: 1 })!.block.key).toBe("B");
  });

  it("一个个新客人进来，等于轮着给", () => {
    const inUse: Record<string, number> = {};
    const got: string[] = [];
    for (let i = 0; i < 4; i++) {
      const k = choosePayment(blocks, null, inUse)!.block.key;
      inUse[k] = (inUse[k] ?? 0) + 1;
      got.push(k);
    }
    expect(got).toEqual(["A", "B", "C", "A"]);
  });

  it("记的那家从文档里删了 / 改名了：重新分，要写回", () => {
    const r = choosePayment(blocks, "Chase", { A: 1 })!;
    expect(r.isNew).toBe(true);
    expect(r.block.key).toBe("B");
  });

  it("没有段就返回 null", () => {
    expect(choosePayment([], "A", {})).toBeNull();
  });
});
