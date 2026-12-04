
export const QR_STATUSES = ["new", "handled", "ignored"] as const;
export type QrStatus = (typeof QR_STATUSES)[number];

export const QR_STATUS_LABEL: Record<QrStatus, string> = {
  new: "新的",
  handled: "处理了",
  ignored: "不管",
};

/** 表单 / URL 里来的状态。认不出来的给 null —— 跟库里的 check 是同一份名单 */
export function parseQrStatus(raw: unknown): QrStatus | null {
  return QR_STATUSES.includes(raw as QrStatus) ? (raw as QrStatus) : null;
}

export const QR_NOTE_MAX = 500;

export type QrFilters = {
  status: QrStatus | "all";
  /** chat_groups.id；"none" = 没挂到群上的（群删了，或者采集 Mac 没拿到名单） */
  group: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URL 参数是人能随手改的，认不出来的值一律当「没筛」。默认只看「新的」 */
export function parseQrFilters(sp: Record<string, string | undefined>): QrFilters {
  const str = (v: string | undefined) => (v ?? "").trim();
  const group = str(sp.group);
  return {
    status: str(sp.status) === "all" ? "all" : parseQrStatus(str(sp.status)) ?? "new",
    group: group === "none" || UUID.test(group) ? group : "",
  };
}

/** 筛选 → URL 参数。默认值（状态「新的」）和空的不写 */
export function qrFiltersQuery(f: QrFilters, overrides: Partial<QrFilters> = {}): string {
  const all = { ...f, ...overrides };
  const params = new URLSearchParams();
  if (all.status !== "new") params.set("status", all.status);
  if (all.group) params.set("group", all.group);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

/** 状态以外的筛选。顶上那排标签要数「换个状态有几条」，所以状态单独比 */
export function keepQrcode(r: { group_id: string | null }, f: QrFilters): boolean {
  if (f.group === "none") return !r.group_id;
  return !f.group || r.group_id === f.group;
}

/** 发言人：截图里没截到名字的是 null / 空串，页面上显示「没认出」 */
export function qrSender(sender: string | null | undefined): string | null {
  const s = (sender ?? "").trim();
  return s || null;
}
