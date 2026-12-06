import { HOLDER_DOC_ID, parseHolderDoc, type HolderEntry } from "./holderDoc";

// 持有人信息文档的内容从哪儿来：服务器内存里记一份，**文档改过才重读**（2026-12-03 用户定的）。
//
// 为什么要记：Google 把这份文档导出成文字要 5~6 秒（等第一个字节就 5.7 秒，是 Google 那边在转，
// 跟我们的代码无关），每点一下等这么久不能用。问一句「文档现在是第几版」只要零点几秒。
//
// 规矩：
//   - **只在内存里**，不写硬盘、不进库、不打日志。服务器重启 / Cloud Run 缩到 0 就没了，下一次点再读
//   - 每次都先问版本号（Drive 的 `version`，文档任何改动都会加一），对不上就重读 ——
//     在 Doc 里改了，下次点就是新的，不会复制出旧内容
//   - **问版本号失败就把记着的整个扔掉、报错**，不拿旧的顶上：最常见的失败是文档取消了共享，
//     那时候还能复制出来就等于撤不掉权限了
//   - 同时好几个人点、正好要重读时，只读一次（共用同一个请求）

export type DocFetch = (url: string, init: { headers: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<any>;
  text(): Promise<string>;
}>;

const FILE_URL = `https://www.googleapis.com/drive/v3/files/${HOLDER_DOC_ID}`;

export class HolderDocError extends Error {}

function failure(status: number): HolderDocError {
  return new HolderDocError(
    status === 403 || status === 404
      ? "读不到持有人文档：文档没共享给服务账号，或者 Drive API 没开"
      : `读持有人文档失败（${status}）`,
  );
}

/**
 * @param parse 导出的纯文本怎么切。默认切成持有人一段段；排期总览实际用的那份（lib/holderDocServer.ts）
 *   一次切出持有人和付款信息两样，共用同一份缓存 —— 分开读的话同一份文档要导出两遍，各等五六秒
 */
export function createHolderDocSource<T = HolderEntry[]>(
  getToken: () => Promise<string>,
  doFetch: DocFetch,
  parse: (raw: string) => T = parseHolderDoc as unknown as (raw: string) => T,
) {
  let cached: { version: string; entries: T } | null = null;
  let loading: { version: string; p: Promise<T> } | null = null;

  return async function holderEntries(): Promise<T> {
    const headers = { Authorization: `Bearer ${await getToken()}` };
    let version: string;
    try {
      const r = await doFetch(`${FILE_URL}?fields=version`, { headers });
      if (!r.ok) throw failure(r.status);
      version = String((await r.json()).version ?? "");
      if (!version) throw new HolderDocError("读持有人文档失败（没拿到版本号）");
    } catch (e) {
      cached = null;
      throw e;
    }
    if (cached && cached.version === version) return cached.entries;
    if (loading && loading.version === version) return loading.p;

    const p = (async () => {
      const r = await doFetch(`${FILE_URL}/export?mimeType=text/plain`, { headers });
      if (!r.ok) throw failure(r.status);
      return parse(await r.text());
    })();
    loading = { version, p };
    try {
      const entries = await p;
      cached = { version, entries };
      return entries;
    } catch (e) {
      cached = null;
      throw e;
    } finally {
      if (loading?.p === p) loading = null;
    }
  };
}
