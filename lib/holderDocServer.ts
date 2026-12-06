import { parseHolderDoc } from "./holderDoc";
import { createHolderDocSource } from "./holderDocSource";
import { googleDocsToken } from "./googleAccessToken";
import { parsePaymentBlocks } from "./paymentInfo";

// 持有人信息那份 Google Doc，服务器上只有这一份缓存（规矩见 lib/holderDocSource.ts）。
// 一次导出切两样：持有人一段段（app/admin/holder-info）、开头的付款信息（app/admin/payment-info）。
// 模块级：同一个服务器进程里所有请求共用这一份内存
export const holderDoc = createHolderDocSource(
  googleDocsToken,
  (url, init) => fetch(url, { ...init, cache: "no-store" }),
  (raw) => ({ entries: parseHolderDoc(raw), payments: parsePaymentBlocks(raw) }),
);
