import type { CopyReply } from "./useHolderCopy";

// 「复制付款信息」按钮拿内容：问服务器这单的客人用哪个账户（app/admin/payment-info）。
// 客人固定一个账户、记在客人身上，挑哪个全在服务端（lib/paymentInfo.ts 的 choosePayment），这里只管拿回来。

export async function loadPaymentCopy(orderId: string): Promise<CopyReply> {
  const r = await fetch("/admin/payment-info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ order: orderId }),
    cache: "no-store",
  });
  const j = (await r.json().catch(() => ({}))) as { group?: "usd" | "cad"; key?: string; text?: string; error?: string };
  if (!j.text || !j.key) return { error: j.error ?? "没拿到付款信息" };
  return {
    name: "付款信息",
    text: j.text,
    // 给自己看的提示里带上是哪家（复制出去的内容里不带银行名）
    toast: `已复制付款信息（${j.key}${j.group === "cad" ? " · 加元" : ""}）`,
  };
}
