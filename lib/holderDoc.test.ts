import { describe, expect, it } from "vitest";
import { accountHidden, buildOrderHolderText, findHolderEntry, parseHolderDoc, stripAccount } from "./holderDoc";

// 造一份跟 Drive 导出纯文本同形状的文字：开头 BOM、\r\n 行尾
function doc(lines: string[]) {
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

const sample = doc([
  "说明文字，不属于任何人",
  "",
  "Name: Amy Li",
  "Birthday: 1/2/2000",
  "Address:",
  "1 Main St",
  "",
  "",
  "Name:Bob  Wang ",
  "Email: b@x.com",
  "Name: Cara Zhou",
  "Zip: 02842",
  "",
  "Name: ",
  "Birthday:",
]);

describe("parseHolderDoc", () => {
  const entries = parseHolderDoc(sample);

  it("从 Name 行切到下一个 Name 行，去掉末尾空行，前言不算", () => {
    expect(entries.map((e) => e.name)).toEqual(["Amy Li", "Bob  Wang", "Cara Zhou"]);
    expect(entries[0].text).toBe("Name: Amy Li\nBirthday: 1/2/2000\nAddress:\n1 Main St");
    expect(entries[2].text).toBe("Name: Cara Zhou\nZip: 02842");
  });

  it("空模板（Name: 后面没名字）不算一个人", () => {
    expect(entries).toHaveLength(3);
  });

  it("BOM 和 \\r 不带进名字和正文", () => {
    const e = parseHolderDoc(doc(["Name: X", "Birthday: 1/1/2001"]));
    expect(e[0].name).toBe("X");
    expect(e[0].text).toBe("Name: X\nBirthday: 1/1/2001");
  });
});

describe("findHolderEntry", () => {
  const entries = parseHolderDoc(sample);

  it("不分大小写、多余空格算一个", () => {
    const m = findHolderEntry(entries, "  bob wang");
    expect(m.ok && m.entry.text).toBe("Name:Bob  Wang \nEmail: b@x.com");
  });

  it("对不上不猜：只写名不写姓也不算", () => {
    expect(findHolderEntry(entries, "Amy").ok).toBe(false);
    expect(findHolderEntry(entries, null).ok).toBe(false);
  });

  it("同名两份不复制", () => {
    const dup = parseHolderDoc(doc(["Name: Amy Li", "a", "Name: amy li", "b"]));
    expect(findHolderEntry(dup, "Amy Li").ok).toBe(false);
    // 两份都不带 Item Holder Number：按 Alpha 挑也挑出两份，照样不给
    expect(findHolderEntry(dup, "Amy Li", false).ok).toBe(false);
  });

  it("同一个人 Beta / Alpha 各一份：带 Item Holder Number 的是 Beta", () => {
    const both = parseHolderDoc(
      doc(["Name: Yu Chen", "Account & Password:", "alpha-pw", "Name: Yu Chen", "Item Holder Number: 123", "Zip: 1"]),
    );
    const ik = findHolderEntry(both, "Yu Chen", true);
    expect(ik.ok && ik.entry.text).toContain("Item Holder Number: 123");
    const ep = findHolderEntry(both, "Yu Chen", false);
    expect(ep.ok && ep.entry.text).toContain("alpha-pw");
    // 不知道是哪种单就不猜
    expect(findHolderEntry(both, "Yu Chen").ok).toBe(false);
  });
});

describe("buildOrderHolderText", () => {
  const entries = parseHolderDoc(
    doc(["Name: Amy Li", "Birthday: 1/2/2000", "", "Name: Bob Wang", "Zip: 1", "Name: Carl Wu", "Zip: 2"]),
  );

  it("男的在前、女的在后，各自编号，人和人之间空一行", () => {
    const r = buildOrderHolderText(
      [
        { holder_name: "Amy Li", holder_gender: "female" },
        { holder_name: "Bob Wang", holder_gender: "male" },
        { holder_name: "Carl Wu", holder_gender: "male" },
      ],
      entries,
    );
    expect(r.ok && r.text).toBe(
      "男1: Name: Bob Wang\nZip: 1\n\n男2: Name: Carl Wu\nZip: 2\n\n女1: Name: Amy Li\nBirthday: 1/2/2000",
    );
    expect(r.ok && r.count).toBe(3);
  });

  it("有一个人对不上就整单不复制，说出是谁", () => {
    const r = buildOrderHolderText(
      [
        { holder_name: "Bob Wang", holder_gender: "male" },
        { holder_name: "Dana Xu", holder_gender: "female" },
      ],
      entries,
    );
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toContain("女1（Dana Xu）");
  });

  it("没分配不复制", () => {
    expect(buildOrderHolderText([], entries).ok).toBe(false);
  });
});

describe("Beta 的单不给账号密码", () => {
  const person = "Name: Amy Li\nEmail: a@x.com\nAddress:\n1 Main St\n\nAccount & Password:\na@x.com\n\n\nSecret730/";

  it("从 Account & Password 那行起到这一段结束全去掉（中间隔着空行的密码也去掉）", () => {
    expect(stripAccount(person)).toBe("Name: Amy Li\nEmail: a@x.com\nAddress:\n1 Main St");
    expect(stripAccount("Name: X\nAccount&Password:\nx\npw")).toBe("Name: X");
    expect(stripAccount("Name: X\nZip: 1")).toBe("Name: X\nZip: 1");
  });

  it("看单子的地点；地点认不出来才看类型", () => {
    expect(accountHidden("locbp", "alpha")).toBe(true);
    expect(accountHidden("locaa", "beta")).toBe(false);
    expect(accountHidden("不认识的地点", "beta")).toBe(true);
    expect(accountHidden(null, "alpha")).toBe(false);
    expect(accountHidden(null, null)).toBe(false);
  });

  it("复制全部：Beta 的单每个人都去掉", () => {
    const entries = parseHolderDoc(doc(person.split("\n")));
    const r = buildOrderHolderText([{ holder_name: "Amy Li", holder_gender: "female" }], entries, "locbp");
    expect(r.ok && r.text).toBe("女1: Name: Amy Li\nEmail: a@x.com\nAddress:\n1 Main St");
    const alpha = buildOrderHolderText([{ holder_name: "Amy Li", holder_gender: "female" }], entries, "locaa");
    expect(alpha.ok && alpha.text).toContain("Secret730/");
  });
});
