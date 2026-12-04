"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabase } from "@/lib/supabase";
import { parseBulkIds } from "@/lib/chatRequests";
import { QR_NOTE_MAX, parseQrFilters, parseQrStatus, qrFiltersQuery } from "@/lib/chatQrcodes";

// 二维码页上的写操作。单独放一个文件，tests/ 才能直接 import 来测。
// 谁改的不用这里记：chat_qrcodes 挂了 log_change，改动记录里有。

const PAGE = "/admin/chat-qrcodes";

/** 存完回到原来那个筛选视图。back 重新过一遍 parseQrFilters 再拼，表单不能把人带去别处 */
function back(formData: FormData, extra = ""): string {
  const raw = String(formData.get("back") ?? "");
  const sp = Object.fromEntries(new URLSearchParams(raw.replace(/^\?/, "")));
  const qs = qrFiltersQuery(parseQrFilters(sp));
  if (!extra) return `${PAGE}${qs}`;
  return `${PAGE}${qs}${qs ? "&" : "?"}${extra}`;
}

export async function updateQrcode(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = parseQrStatus(formData.get("status"));
  if (!id || !status) redirect(back(formData, "error=bad"));

  const patch: { status: string; admin_note?: string | null } = { status: status! };
  if (formData.has("admin_note")) {
    patch.admin_note = String(formData.get("admin_note")).trim().slice(0, QR_NOTE_MAX) || null;
  }
  const { error } = await supabase.from("chat_qrcodes").update(patch).eq("id", id);
  if (error) throw new Error(error.message);

  revalidatePath(PAGE);
  redirect(back(formData));
}

/** 批量改状态。id 和状态都在服务端重新验一遍：勾选集是浏览器里攒的 */
export async function bulkUpdateQrcodes(formData: FormData) {
  const ids = parseBulkIds(formData.getAll("ids"));
  const status = parseQrStatus(formData.get("bulk_status"));
  if (!ids.length) redirect(back(formData, "error=none_selected"));
  if (!status) redirect(back(formData, "error=bad"));

  const { error } = await supabase.from("chat_qrcodes").update({ status }).in("id", ids);
  if (error) throw new Error(error.message);

  revalidatePath(PAGE);
  redirect(back(formData, `bulk=${ids.length}`));
}
