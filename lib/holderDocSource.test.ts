import { describe, expect, it } from "vitest";
import { createHolderDocSource, type DocFetch } from "./holderDocSource";

// 假的 Google：版本号和导出内容都能随时改，记下每次被问了什么
function fakeGoogle() {
  const g = {
    version: "1",
    text: "Name: Amy Li\r\nBirthday: 1/2/2000\r\n",
    metaStatus: 200,
    calls: [] as string[],
  };
  const doFetch: DocFetch = async (url) => {
    const isExport = url.includes("/export");
    g.calls.push(isExport ? "export" : "version");
    const status = isExport ? 200 : g.metaStatus;
    return {
      ok: status === 200,
      status,
      json: async () => ({ version: g.version }),
      text: async () => g.text,
    };
  };
  return { g, src: createHolderDocSource(async () => "tok", doFetch) };
}

describe("createHolderDocSource", () => {
  it("版本号没变就不再导出", async () => {
    const { g, src } = fakeGoogle();
    await src();
    await src();
    expect(g.calls).toEqual(["version", "export", "version"]);
  });

  it("文档改过（版本号变了）就重读，拿到的是新内容", async () => {
    const { g, src } = fakeGoogle();
    await src();
    g.version = "2";
    g.text = "Name: Amy Li\r\nBirthday: 3/4/2001\r\n";
    const e = await src();
    expect(e[0].text).toBe("Name: Amy Li\nBirthday: 3/4/2001");
    expect(g.calls.filter((c) => c === "export")).toHaveLength(2);
  });

  it("取消共享（问版本号 403）就报错，之后不再拿旧的顶上", async () => {
    const { g, src } = fakeGoogle();
    await src();
    g.metaStatus = 403;
    await expect(src()).rejects.toThrow(/没共享/);
    // 又能读了也要重新导出，不能用 403 之前记着的那份
    g.metaStatus = 200;
    await src();
    expect(g.calls.filter((c) => c === "export")).toHaveLength(2);
  });

  it("同时好几个请求只导出一次", async () => {
    const { g, src } = fakeGoogle();
    await Promise.all([src(), src(), src()]);
    expect(g.calls.filter((c) => c === "export")).toHaveLength(1);
  });
});
