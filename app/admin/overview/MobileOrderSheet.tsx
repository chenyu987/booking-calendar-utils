"use client";

import { useHolderCopy, Icon, ICON_COPY, ICON_CHECK, ICON_X } from "./useHolderCopy";
import { loadPaymentCopy } from "./paymentCopy";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSheetDrag } from "./useSheetDrag";
import { useRouter } from "next/navigation";
import type { OverviewModel } from "@/lib/overviewModel";
import { displayName } from "@/lib/person";
import { formatParty } from "@/lib/party";
import { computeNeed, formatNeed } from "@/lib/assignment";
import { contiguousRuns, dateRangeToArray, formatDayRanges } from "@/lib/dates";
import { autoTotal, defaultDayPrice, rescaleAmount, type DayPrices } from "@/lib/pricing";
import type { ItemMode } from "@/lib/itemMode";
import { parseCount } from "@/lib/party";
import { statusColor, statusOptions } from "@/lib/orderStatus";
import { isUnknownLocation, locationHintFor } from "@/lib/locations";
import MobileDateInput from "./MobileDateInput";
import { mobileCandidateOrder, nameCandidates } from "@/lib/assignPanel";
import { refetchOrRefresh } from "./liveData";
import { holderPhotoUrl } from "@/lib/holderPhoto";
import type { Admin } from "@/lib/admins";
import { effectiveAdminId } from "@/lib/orderFrame";
import { sortChronologically, toBookingRuns, type Booking } from "@/lib/booking";

// 排期总览手机版：点一单从底下弹出来的详情面板。
//
// 能干的事（2026-12-01 用户定的手机上要干的）：
//   · 改状态 / 金额 / 备注 —— 点「保存」才写（手机上没有「点别处 = 退出编辑 = 存」那一套，
//     手指一滑就算点别处，太容易误存）。写库走桌面分配态同一条路（save-field），只发改了的字段
//     存上了就关掉面板回列表（2026-12-03），存不上面板留着、写出原因
//   · 分配 / 撤销分配 —— 走桌面同一条路（assign），校验全在服务端（lib/assignable.ts），
//     这边候选只是「点得到」（lib/assignPanel.ts 的 nameCandidates，桌面浮动条打名字分配用的同一份）
// 存完只拉这一单合进来（liveData.ts 的 refetchOrRefresh），面板上的值跟着模型变，不整页重画。

export default function MobileOrderSheet({
  orderId,
  model,
  admins,
  primaryAdminId,
  today,
  itemMode,
  dayPrices,
  deleteAction,
  onClose,
}: {
  orderId: string;
  model: OverviewModel;
  /** 「谁的单」下拉的名单 */
  admins: Admin[];
  primaryAdminId: string | null;
  /** 今天（服务端定的）：持有人踪迹里哪几段算过去了 */
  today: string;
  /** 原来没总价、改了人数 / 日期时按默认单价算 */
  itemMode: ItemMode;
  dayPrices: DayPrices;
  deleteAction: (formData: FormData) => Promise<void>;
  onClose: () => void;
}) {
  const router = useRouter();
  const o: any = (model.withDays as any[]).find((x) => x.id === orderId);
  const editor = model.instantEditors[orderId];
  const cards: any[] = model.assignedTo.get(orderId) ?? [];

  // 面板开着时底下那页别跟着滚。**撤销点**：关面板 / 卸载时还原（命令式改了 DOM 就得自己负责撤）
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // 按住往下滑收起（useSheetDrag.ts）
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  useSheetDrag(panelRef, backdropRef, onClose);

  // 单子没了（被别人删了、被筛掉了）就关掉
  useEffect(() => {
    if (!o) onClose();
  }, [o, onClose]);

  if (!o) return null;
  return (
    <div
      data-m-sheet={orderId}
      style={{ position: "fixed", inset: 0, zIndex: 950, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}
    >
      <div ref={backdropRef} onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.4)" }} />
      <div
        ref={panelRef}
        data-m-sheet-panel
        style={{
          position: "relative",
          maxHeight: "88vh",
          overscrollBehaviorY: "contain",
          overflowY: "auto",
          background: "var(--bg)",
          borderRadius: "14px 14px 0 0",
          padding: "8px 16px calc(16px + env(safe-area-inset-bottom))",
          boxShadow: "0 -4px 20px rgba(0,0,0,.2)",
        }}
      >
        <div style={{ width: 40, height: 4, borderRadius: 2, background: "var(--border-strong)", margin: "0 auto 10px" }} />
        <Header o={o} />
        {/* key：存完新数据合进来以后表单从新值重新开始（存的就是这些值，不会丢打的字） */}
        <EditForm
          key={[o.status, o.amount, editor?.note ?? "", o.male_count, o.female_count, o.admin_id, ...(o.demand_days ?? [])].join("|")}
          o={o}
          note={editor?.note ?? ""}
          admins={admins}
          primaryAdminId={primaryAdminId}
          itemMode={itemMode}
          dayPrices={dayPrices}
          today={today}
          onSaved={() => refetchOrRefresh({ orders: [orderId], notes: [orderId] }, () => router.refresh())}
          onClose={onClose}
        />
        <AssignSection o={o} cards={cards} editor={editor} model={model} today={today} />
        <DeleteSection orderId={orderId} deleteAction={deleteAction} onClose={onClose} />
      </div>
    </div>
  );
}

// 删单（2026-12-05 用户要的：手机上原来删不了）。放在面板最底下、跟别的按钮隔开 —— 删是最少用、最不能手滑的那个。
// 真删库（配的资源、收款记录跟着级联删掉，lib/deleteOrder.ts），所以点两下：第一下变红写「再点一下确认删除」，
// 3 秒内再点才删。不用 window.confirm（跟电脑版 DeleteOrderButton 同一个理由）。
// 确认了就先关面板，删库在后台；删完只拉这一单（拉回来是「没了」，列表上就去掉），失败了提示
function DeleteSection({
  orderId,
  deleteAction,
  onClose,
}: {
  orderId: string;
  deleteAction: (formData: FormData) => Promise<void>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);

  async function onClick() {
    if (!armed) return setArmed(true);
    onClose();
    const fd = new FormData();
    fd.set("order_id", orderId);
    try {
      await deleteAction(fd);
      refetchOrRefresh({ orders: [orderId] }, () => router.refresh());
    } catch {
      alert("删除失败，请重试");
    }
  }

  return (
    <div style={{ marginTop: 24, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
      <button
        type="button"
        data-m-delete
        onClick={onClick}
        style={{
          width: "100%",
          height: 44,
          borderRadius: 10,
          fontSize: 16,
          fontWeight: 500,
          border: `1px solid ${armed ? "var(--danger)" : "var(--border)"}`,
          background: armed ? "var(--danger)" : "transparent",
          color: armed ? "var(--on-solid)" : "var(--danger)",
        }}
      >
        {armed ? "再点一下确认删除" : "删除这单"}
      </button>
      {armed && (
        <div style={{ fontSize: 12, color: "var(--text-muted)", textAlign: "center", marginTop: 6 }}>
          配的资源、收款记录会一起删掉，不能撤销
        </div>
      )}
    </div>
  );
}

function Header({ o }: { o: any }) {
  const days = [...(o.demand_days as string[])].sort();
  const bad = isUnknownLocation(o.location);
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 8, marginBottom: 12 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 19, fontWeight: 600 }}>{displayName(o.customers)}</div>
        <div style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 2 }}>
          <span style={{ color: bad ? "var(--danger)" : undefined }}>{o.location ?? "（没填地点）"}</span>
          {" · "}
          {formatParty(o.male_count, o.female_count)}
          {" · "}
          {formatDayRanges(days)}（{days.length} 天）
        </div>
        {bad && o.location && (
          <div style={{ fontSize: 12, color: "var(--danger)", marginTop: 2 }}>⚠ {locationHintFor(o.location)}</div>
        )}
      </div>
      {/* 没有 ×：往下滑或点外面就收（2026-12-05 用户说能滑就不要叉了） */}
    </div>
  );
}

const fieldLabel: React.CSSProperties = { fontSize: 12, color: "var(--text-muted)", marginBottom: 4 };
// 16px：iOS 上输入框字号小于 16 时一点进去整页会自动放大，再也缩不回来
const fieldInput: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  fontSize: 16,
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid var(--border-strong)",
  background: "var(--surface)",
  color: "var(--text)",
};
export const primaryBtn: React.CSSProperties = {
  fontSize: 16,
  padding: "10px 16px",
  borderRadius: 10,
  border: "none",
  background: "var(--solid-bg)",
  color: "var(--on-solid)",
  fontWeight: 500,
};

function EditForm({
  o,
  note: origNote,
  admins,
  primaryAdminId,
  itemMode,
  dayPrices,
  today,
  onSaved,
  onClose,
}: {
  o: any;
  note: string;
  admins: Admin[];
  primaryAdminId: string | null;
  /** 原来没总价时按默认单价算：地点认得出按地点，认不出看 Alpha / Beta 开关（lib/pricing.ts 的 defaultDayPrice） */
  itemMode: ItemMode;
  dayPrices: DayPrices;
  today: string;
  onSaved: () => Promise<boolean>;
  /** 存上了就关掉面板回列表 */
  onClose: () => void;
}) {
  // 这单算谁的：没写的算主要管理员的（lib/orderFrame.ts，跟色块边框、筛选同一个口径）
  const origAdminId = effectiveAdminId(o.admin_id, primaryAdminId) ?? "";
  const [adminId, setAdminId] = useState(origAdminId);
  const origAmount = o.amount != null ? String(o.amount) : "";
  const [status, setStatus] = useState<string>(o.status ?? "");
  const [amount, setAmount] = useState(origAmount);
  const [note, setNote] = useState(origNote);
  // 日期：一段连续的一对开始 / 结束（不连续的单，比如只用 24、25、27，就是两对）
  const origRuns = useMemo(
    () => contiguousRuns([...(o.demand_days ?? [])].sort()).map((r) => ({ start: r[0], end: r[r.length - 1] })),
    [o.demand_days]
  );
  const [runs, setRuns] = useState(origRuns);
  const origMale = String(o.male_count ?? 0);
  const origFemale = String(o.female_count ?? 0);
  const [male, setMale] = useState(origMale);
  const [female, setFemale] = useState(origFemale);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // 总价没手改过：天数 / 人数一变，框里当场显示新算出来的，存的时候明确带上（不再交给服务端悄悄算）。
  //   · 原来有总价 → 按比例（每人每天的价不变），跟服务端 rescaleAmount 同一份
  //   · 原来是空的、或者原来 0 人算不出单价 → 设置里的每人每天默认价 × 天数 × 人数（跟建单表单同一套）
  // 2026-12-01 抓到：建单时 0 人 → 总价空；详情里改成 1 男，服务端按「空 × 比例」还是空，总价就一直没了
  const [amountTouched, setAmountTouched] = useState(false);
  const origDays = (o.demand_days ?? []).length;
  const origParty = (o.male_count ?? 0) + (o.female_count ?? 0);
  const newDays = runs.every((r) => r.start && r.end && r.end >= r.start)
    ? runs.reduce((n, r) => n + dateRangeToArray(r.start, r.end).length, 0)
    : origDays;
  const newParty = parseCount(male) + parseCount(female);
  const sizeChanged = newDays !== origDays || newParty !== origParty;
  let autoAmount = origAmount;
  if (sizeChanged) {
    const scaled = origAmount !== "" && origDays * origParty > 0
      ? rescaleAmount(Number(origAmount), { days: origDays, party: origParty }, { days: newDays, party: newParty })
      : null;
    const perDay = defaultDayPrice(o.location, itemMode, dayPrices);
    autoAmount =
      scaled != null
        ? String(scaled)
        : (autoTotal(perDay == null ? "" : String(perDay), newDays, newParty) ?? origAmount);
  }
  const shownAmount = amountTouched ? amount : autoAmount;

  const changes: Record<string, unknown> = {};
  if (status !== (o.status ?? "")) changes.status = status;
  if (shownAmount.trim() !== origAmount) changes.amount = shownAmount.trim() === "" ? null : Number(shownAmount);
  if (note.trim() !== origNote.trim()) changes.note = note;
  if (adminId && adminId !== origAdminId) changes.admin_id = adminId;
  // 人数：save-field 要两个一起给；没手改总价的话它按每人每天的价钱把总价跟着算（跟电脑版一样）
  if (parseCount(male) !== Number(origMale) || parseCount(female) !== Number(origFemale)) {
    changes.male_count = parseCount(male);
    changes.female_count = parseCount(female);
  }
  const changedRuns = runs.map((r, i) => ({ ...r, orig: origRuns[i] })).filter((r) => r.start !== r.orig.start || r.end !== r.orig.end);
  // 每段结束不早于开始；段和段之间不重叠、按先后排（不然改完两段并成一段，后一段就找不到了）
  const datesBad = runs.some((r, i) => !r.start || !r.end || r.end < r.start || (i > 0 && r.start <= runs[i - 1].end));
  const dirty = Object.keys(changes).length > 0 || changedRuns.length > 0;
  const amountBad = shownAmount.trim() !== "" && !(Number.isFinite(Number(shownAmount)) && Number(shownAmount) >= 0);

  async function save() {
    if (!dirty || amountBad || datesBad) return;
    // 金额清空：save-field 那条路不收 null（只认 ≥0 的数），清空就当没改，别悄悄写成 0
    if (changes.amount === null) delete changes.amount;
    setSaving(true);
    setError("");
    const post = async (url: string, body: object) => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `保存失败（${res.status}）`);
      }
    };
    try {
      // 日期先改：走电脑上拖色块边缘那条路（resize），「同一个资源同一天配两单」在那儿拦，
      // 拦住时一天都不写、原因带回来显示。天数变了它把总价按比例跟着改 ——
      // 所以先改日期、后存别的：这次手改了总价，就以手改的为准
      for (const r of changedRuns) {
        await post("/admin/overview/resize", {
          order_id: o.id,
          run_start: r.orig.start,
          run_end: r.orig.end,
          new_start: r.start,
          new_end: r.end,
        });
      }
      if (Object.keys(changes).length > 0) await post("/admin/overview/save-field", { order_id: o.id, ...changes });
      await onSaved();
      // 存上了就关面板回列表（2026-12-03 用户要的：点了保存就是改完了，不用再停在这儿）。
      // 存不上走下面的 catch，面板留着、打的字留着、写出原因
      onClose();
    } catch (e: any) {
      setError(e.message ?? "保存失败");
      // 日期改了一半（多段的单前面几段存上了）也要拉一次，界面跟库对上
      await onSaved().catch(() => {});
    } finally {
      setSaving(false);
    }
  }

  const c = statusColor(status);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingBottom: 16, borderBottom: "1px solid var(--border)" }}>
      <div style={{ display: "flex", gap: 10 }}>
        <label style={{ flex: 1 }}>
          <div style={fieldLabel}>状态</div>
          <select
            aria-label="状态"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            style={{ ...fieldInput, background: c.bg, color: c.text, borderColor: c.border }}
          >
            {statusOptions(o.status).map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <label style={{ width: 120 }}>
          <div style={fieldLabel}>总价 $</div>
          <input
            aria-label="总价"
            inputMode="decimal"
            value={shownAmount}
            onChange={(e) => {
              setAmount(e.target.value);
              setAmountTouched(true);
            }}
            style={{ ...fieldInput, borderColor: amountBad ? "var(--danger)" : undefined }}
          />
        </label>
      </div>
      <div>
        <div style={fieldLabel}>日期</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {runs.map((r, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <MobileDateInput
                  label="开始"
                  value={r.start}
                  rangeStart={r.start}
                  rangeEnd={r.end}
                  today={today}
                  onChange={(v) => {
                    // 开始挪到结束后面了：结束跟着挪
                    setRuns((rs) => rs.map((x, j) => (j === i ? { start: v, end: x.end < v ? v : x.end } : x)));
                  }}
                  style={{ ...fieldInput, width: "100%" }}
                />
              </div>
              <span style={{ color: "var(--text-muted)" }}>–</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <MobileDateInput
                  label="结束"
                  value={r.end}
                  min={r.start}
                  rangeStart={r.start}
                  rangeEnd={r.end}
                  today={today}
                  onChange={(v) => setRuns((rs) => rs.map((x, j) => (j === i ? { ...x, end: v } : x)))}
                  style={{ ...fieldInput, width: "100%" }}
                />
              </div>
            </div>
          ))}
        </div>
        {datesBad && <div style={{ fontSize: 12, color: "var(--danger)", marginTop: 4 }}>日期不对：结束不能早于开始，几段之间不能重叠</div>}
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <label style={{ flex: 1 }}>
          <div style={fieldLabel}>男</div>
          <input aria-label="男" inputMode="numeric" value={male} onChange={(e) => setMale(e.target.value)} style={fieldInput} />
        </label>
        <label style={{ flex: 1 }}>
          <div style={fieldLabel}>女</div>
          <input aria-label="女" inputMode="numeric" value={female} onChange={(e) => setFemale(e.target.value)} style={fieldInput} />
        </label>
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
        {/* 谁的单（orders.admin_id），放备注旁边（2026-12-01 用户要的）。跟电脑版分配浮动条那个下拉同一回事：
            存走 save-field 的 admin_id，「谁的客人」跟着挪 */}
        {admins.length > 0 && (
          <label style={{ width: 130, flexShrink: 0 }}>
            <div style={fieldLabel}>谁的单</div>
            <select aria-label="谁的单" value={adminId} onChange={(e) => setAdminId(e.target.value)} style={fieldInput}>
              {!origAdminId && (
                <option value="" disabled>
                  没标
                </option>
              )}
              {admins.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} 的单
                </option>
              ))}
            </select>
          </label>
        )}
        <label style={{ flex: 1, minWidth: 0 }}>
          <div style={fieldLabel}>备注</div>
          {/* 平时跟总价框一样高（一行），字多了自己往下长（field-sizing:content），不用拖角 */}
          {/* 不受控（defaultValue）：React 往框里回写值会把 iPhone 拼音输入打断 —— 拼音留在框里、候选词出不来
              （2026-12-05 用户在主屏幕 App 里踩到的）。改了什么照样从 onChange 记下来 */}
          <textarea
            defaultValue={note}
            onChange={(e) => setNote(e.target.value)}
            rows={1}
            style={{ ...fieldInput, resize: "none", fieldSizing: "content", maxHeight: 120 } as React.CSSProperties}
          />
        </label>
      </div>
      {error && <div style={{ color: "var(--danger)", fontSize: 14 }}>{error}</div>}
      <button
        type="button"
        onClick={save}
        disabled={!dirty || saving || amountBad || datesBad}
        style={{ ...primaryBtn, opacity: !dirty || saving || amountBad || datesBad ? 0.4 : 1 }}
      >
        {saving ? "保存中…" : "保存"}
      </button>
    </div>
  );
}

function AssignSection({
  o,
  cards,
  editor,
  model,
  today,
}: {
  o: any;
  cards: any[];
  editor: OverviewModel["instantEditors"][string] | undefined;
  model: OverviewModel;
  today: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  /** 只看男资源 / 女资源（一男一女的单两种资源混在一起不好挑） */
  const [sex, setSex] = useState<"" | "男" | "女">("");
  const need = computeNeed(o, cards);
  const panelOrder = model.panelOrders[o.id];
  // 已取消的不用分配（未确认的照样能配，跟桌面一样）
  const inactive = o.status === "cancelled";

  // 候选：配得上、这个性别还有缺口的资源（桌面浮动条打名字分配同一份），
  // 排成 ★★ → ★ → 没星、每档按年龄（mobileCandidateOrder：手机上滑不动，有星的先摆出来）
  const candidates = useMemo(
    () =>
      panelOrder
        ? mobileCandidateOrder(
            nameCandidates(panelOrder, model.modeResources, Object.fromEntries(model.bookedDays), model.assignHistory)
          )
        : [],
    [panelOrder, model]
  );
  // 候选只带了 id / 名字 / 提示，照片路径从资源上取
  const resourceById = useMemo(() => new Map(model.modeResources.map((s: any) => [s.id, s])), [model.modeResources]);
  // 点照片放大看（登记资源，配之前对一眼长相）
  const [zoom, setZoom] = useState<{ url: string; name: string } | null>(null);
  const shown = candidates.filter(
    (c) =>
      (!q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase())) &&
      // hint 第一段就是「男」/「女」（nameCandidates 拼的）
      (!sex || c.hint.startsWith(sex))
  );
  const bothSexes = need.maleGap > 0 && need.femaleGap > 0;
  // 默认只列前几张，底下一个「展开」（2026-12-11 用户要的：不要下面一大长串）。搜名字时全列
  const [expanded, setExpanded] = useState(false);
  const searching = q.trim() !== "";
  const visible = expanded || searching ? shown : shown.slice(0, MOBILE_CANDIDATE_LIMIT);
  // 「撤掉」点了一下、等着再点一下确认的那个资源。3 秒不点就变回来（别让一个红按钮一直挂着）
  const [confirming, setConfirming] = useState<string | null>(null);
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(null), 3000);
    return () => clearTimeout(t);
  }, [confirming]);

  async function call(resourceId: string, op: "add" | "remove") {
    setBusy(resourceId);
    setError("");
    try {
      const res = await fetch("/admin/overview/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: o.id, resource_id: resourceId, op }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `操作失败（${res.status}）`);
      }
      await refetchOrRefresh({ orders: [o.id], resources: [resourceId] }, () => router.refresh());
      setQ("");
    } catch (e: any) {
      setError(e.message ?? "操作失败");
    } finally {
      setBusy(null);
    }
  }

  const clashOf = new Map((editor?.cards ?? []).map((c) => [c.id, c.clash]));
  return (
    <div style={{ paddingTop: 14 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>分配</span>
        <span style={{ fontSize: 14, color: need.isComplete ? "var(--ok)" : "var(--warn)", fontWeight: 500 }}>
          {need.isComplete ? "✓ 已配齐" : formatNeed(need)}
        </span>
        <span style={{ marginLeft: "auto", alignSelf: "center", display: "inline-flex", gap: 6 }}>
          {/* 复制让客人付钱的那段（一个客人固定一个账户；paymentCopy.ts）。没分配也有：常常是先收钱再分配 */}
          <PaymentCopyButton orderId={o.id} />
          {/* 一键复制这单所有人（男1 / 女1 …），配了资源才有 */}
          {cards.length > 0 && <HolderCopyAllButton orderId={o.id} />}
        </span>
      </div>

      {cards.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
          {cards.map((s: any) => (
            <div
              key={s.id}
              data-m-assigned={s.holder_name}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 10px",
                borderRadius: 8,
                border: `1px solid ${clashOf.get(s.id) ? "var(--danger)" : "var(--border)"}`,
                background: "var(--surface-2)",
              }}
            >
              <Avatar path={s.holder_photo_path} name={s.holder_name} onZoom={setZoom} />
              <HolderLines s={s} bookings={model.bookingsByResource.get(s.id) ?? []} today={today} />
              {clashOf.get(s.id) && <span style={{ fontSize: 12, color: "var(--danger)", flexShrink: 0 }}>⚠ 撞单</span>}
              {/* 复制持有人文档里这个人那一段（电脑版是点资源名；手机上点名字没人想得到，放个看得见的按钮） */}
              <HolderCopyButton resourceId={s.id} orderId={o.id} name={s.holder_name ?? ""} />
              {/* 确认做在按钮上，**不用 window.confirm**：Claude 自带的浏览器会把原生弹窗当「取消」，
                  点了跟没点一样（2026-12-01 用户在那儿点「撤掉」没反应）。电脑版「删除这单」早就是这么做的：
                  点一下变红，再点一下才撤；3 秒不点自己变回来 */}
              <button
                type="button"
                aria-label={confirming === s.id ? `确认撤掉 ${s.holder_name}` : `撤掉 ${s.holder_name}`}
                disabled={busy !== null}
                onClick={() => {
                  if (confirming === s.id) {
                    setConfirming(null);
                    call(s.id, "remove");
                  } else {
                    setConfirming(s.id);
                  }
                }}
                title={confirming === s.id ? "再点一下确认撤掉" : "撤掉这个资源"}
                style={{
                  ...ICON_BTN,
                  border: confirming === s.id ? "1px solid var(--danger)" : "1px solid var(--border-strong)",
                  background: confirming === s.id ? "var(--danger)" : "var(--surface)",
                  color: confirming === s.id ? "var(--on-solid)" : "var(--danger)",
                }}
              >
                {/* 等确认：同一个叉，按钮变成红底白叉（大小不变），3 秒不点自己变回来 */}
                {busy === s.id ? "…" : <Icon d={ICON_X} />}
              </button>
            </div>
          ))}
        </div>
      )}

      {error && <div style={{ color: "var(--danger)", fontSize: 14, marginBottom: 8 }}>{error}</div>}

      {!need.isComplete && !inactive && (
        <>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`搜持有人（${candidates.length} 张能配）`}
            style={{ ...fieldInput, marginBottom: 8 }}
          />
          {bothSexes && (
            <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
              {(["", "男", "女"] as const).map((x) => (
                <button
                  key={x || "all"}
                  type="button"
                  onClick={() => setSex(x)}
                  style={{
                    fontSize: 14,
                    padding: "5px 14px",
                    borderRadius: 999,
                    border: "1px solid var(--border-strong)",
                    background: sex === x ? "var(--solid-bg)" : "var(--surface)",
                    color: sex === x ? "var(--on-solid)" : "var(--text)",
                  }}
                >
                  {x ? `${x}资源` : "全部"}
                </button>
              ))}
            </div>
          )}
          {shown.length === 0 && (
            <div style={{ fontSize: 14, color: "var(--text-muted)", padding: "8px 0" }}>
              {candidates.length === 0 ? "没有能配的资源（性别、有效期、类型、那几天空不空都对得上的）" : "没搜到"}
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {visible.map((c) => (
              // 点整行就配上（2026-12-01 用户定的：不要单独的按钮）。点照片是放大看，不配
              <button
                type="button"
                key={c.id}
                data-m-candidate={c.name}
                aria-label={`配这单：${c.name}`}
                disabled={busy !== null}
                onClick={() => call(c.id, "add")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  width: "100%",
                  textAlign: "left",
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: busy === c.id ? "var(--surface-2)" : "var(--surface)",
                  color: "var(--text)",
                  opacity: busy !== null && busy !== c.id ? 0.5 : 1,
                }}
              >
                <Avatar path={resourceById.get(c.id)?.holder_photo_path} name={c.name} onZoom={setZoom} />
                <HolderLines s={resourceById.get(c.id) ?? { holder_name: c.name }} bookings={model.bookingsByResource.get(c.id) ?? []} today={today} />
                {busy === c.id ? (
                  <span style={{ fontSize: 13, color: "var(--text-muted)" }}>分配中…</span>
                ) : (
                  // 跟电脑版资源清单一样：★★ = 这个客人租过这个资源，★ = 推荐
                  c.stars > 0 && (
                    <span style={{ color: "var(--warn)", fontSize: 15, flexShrink: 0 }}>{c.stars === 2 ? "★★" : "★"}</span>
                  )
                )}
              </button>
            ))}
            {!searching && shown.length > MOBILE_CANDIDATE_LIMIT && (
              <button
                type="button"
                onClick={() => setExpanded((x) => !x)}
                style={{
                  fontSize: 14,
                  color: "var(--text-muted)",
                  background: "none",
                  border: "none",
                  padding: "8px 0",
                  textAlign: "center",
                }}
              >
                {expanded ? "收起" : `展开剩下 ${shown.length - MOBILE_CANDIDATE_LIMIT} 张`}
              </button>
            )}
          </div>
        </>
      )}
      {zoom && (
        <div
          onClick={() => setZoom(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(0,0,0,.75)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
          }}
        >
          <img
            src={zoom.url}
            alt={`${zoom.name} 的照片`}
            style={{ width: "min(80vw, 360px)", aspectRatio: "4 / 5", objectFit: "cover", borderRadius: 12 }}
          />
          <div style={{ color: "#fff", fontSize: 16 }}>{zoom.name}</div>
        </div>
      )}
    </div>
  );
}

// 持有人那两行，跟电脑版资源清单一个排法（2026-12-01 用户要的）：
//   名字 生日              ← 只写生日不写年龄（两个都写是同一份信息写两遍）；没填要说出来。
//                            名字前不放 ♂♀（2026-12-03 用户说丑，看名字就知道男女）
//   11/25 locaj · 11/28 locaj  ← 这个资源排过哪些日子、去的哪个地点（lib/booking.ts，电脑版同一份），
//                            过去的淡一点；横着滑，默认停在最右边 = 最近那次
function HolderLines({ s, bookings, today }: { s: any; bookings: Booking[]; today: string }) {
  const runs = sortChronologically(toBookingRuns(bookings, today));
  return (
    <div style={{ minWidth: 0, flex: 1 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0, whiteSpace: "nowrap" }}>
        <span style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis" }}>
          {s.holder_name}
        </span>
        <span style={{ fontSize: 12, color: "var(--text-muted)", flexShrink: 0 }}>
          {s.holder_date_of_birth || <span style={{ color: "var(--text-faint)" }}>生日没填</span>}
        </span>
      </div>
      <div
        data-m-trace
        // 挂上就滚到最右边：一眼看到的是最近那次，早的往左滑
        ref={(el) => {
          if (el) el.scrollLeft = el.scrollWidth;
        }}
        className="m-trace"
        style={{ fontSize: 12, whiteSpace: "nowrap", overflowX: "auto", scrollbarWidth: "none", marginTop: 1 }}
      >
        {runs.length === 0 ? (
          <span style={{ color: "var(--text-faint)" }}>未排期</span>
        ) : (
          runs.map((r, i) => (
            <span key={`${r.start}-${r.location ?? ""}-${i}`} style={{ opacity: r.past ? 0.5 : 1 }}>
              {i > 0 && <span style={{ color: "var(--text-faint)" }}> · </span>}
              <span style={{ color: "var(--link)" }}>{r.label}</span>{" "}
              <span style={{ color: r.location ? "var(--text-muted)" : "var(--text-faint)" }}>{r.location ?? "地点没填"}</span>
            </span>
          ))
        )}
      </div>
    </div>
  );
}

// 持有人照片（登记资源，分配时看一眼长相）。电脑版那个 HolderAvatar 是鼠标停上去出大图，手机上没有悬停：
// 这个是点一下放大（不往外冒点击 —— 候选整行是「配上」，点照片不能顺手配了）。
// 没照片的是名字首字母的灰圆，占同样大的位置，名字对齐
const AVATAR = 40;
function Avatar({
  path,
  name,
  onZoom,
}: {
  path: string | null | undefined;
  name: string | null;
  onZoom: (z: { url: string; name: string }) => void;
}) {
  const url = holderPhotoUrl(path);
  const base = { width: AVATAR, height: AVATAR, borderRadius: "50%", flexShrink: 0 } as const;
  if (!url) {
    return (
      <span
        aria-hidden
        style={{
          ...base,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--surface-2)",
          color: "var(--text-faint)",
          fontSize: 14,
          border: "1px dashed var(--border)",
          boxSizing: "border-box",
        }}
      >
        {(name ?? "?").trim().charAt(0).toUpperCase() || "?"}
      </span>
    );
  }
  return (
    <img
      src={url}
      alt={name ? `${name} 的照片` : "持有人照片"}
      loading="lazy"
      decoding="async"
      onClick={(e) => {
        e.stopPropagation();
        onZoom({ url, name: name ?? "" });
      }}
      style={{ ...base, objectFit: "cover", display: "block", background: "var(--border)" }}
    />
  );
}

// 资源那一条右边的两个图标按钮（复制、撤掉）：**一样大、任何状态下都不变大小**
// （2026-12-03 用户说的：点前点后别变大小）。状态只换图标和颜色
/** 手机分配候选默认列几张，多的收起来（一屏大概放得下这么多） */
const MOBILE_CANDIDATE_LIMIT = 12;

const ICON_BTN: React.CSSProperties = {
  width: 36,
  height: 36,
  padding: 0,
  borderRadius: 8,
  flexShrink: 0,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 14,
  lineHeight: 1,
};
/** 手机版：复制付款信息。跟电脑版浮动条上那个同一份（paymentCopy.ts） */
function PaymentCopyButton({ orderId }: { orderId: string }) {
  const { phase, copy, toasts } = useHolderCopy(() => loadPaymentCopy(orderId), "付款信息", "再点一下付款信息");
  return (
    <>
      <button
        type="button"
        aria-label="复制付款信息"
        title={phase === "retry" ? "再点一下复制" : "复制付款信息"}
        onClick={copy}
        disabled={phase === "busy"}
        style={{
          height: 32,
          width: 92,
          padding: 0,
          borderRadius: 8,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 4,
          fontSize: 13,
          whiteSpace: "nowrap",
          border: `1px solid ${phase === "retry" ? "var(--warn)" : "var(--border-strong)"}`,
          background: "var(--surface)",
          color: phase === "done" ? "var(--ok)" : phase === "retry" ? "var(--warn)" : "var(--text)",
        }}
      >
        {phase === "busy" ? "…" : <Icon d={phase === "done" ? ICON_CHECK : ICON_COPY} size={16} />}
        {phase === "busy" ? null : "付款信息"}
      </button>
      {toasts}
    </>
  );
}

/** 手机版：复制这单所有人（男1: … 女1: …）。逻辑同上，问的是整单 */
function HolderCopyAllButton({ orderId }: { orderId: string }) {
  const { phase, copy, toasts } = useHolderCopy(`order=${encodeURIComponent(orderId)}`, "这单所有人", "再点一下复制全部");
  return (
    <>
      <button
        type="button"
        aria-label="复制这单所有人的信息"
        title={phase === "retry" ? "再点一下复制" : "复制这单所有人的信息"}
        onClick={copy}
        disabled={phase === "busy"}
        style={{
          // 带字，跟单人那个只有图标的分开；宽度写死，状态变了不变大小
          height: 32,
          width: 92,
          padding: 0,
          borderRadius: 8,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 4,
          fontSize: 13,
          whiteSpace: "nowrap",
          border: `1px solid ${phase === "retry" ? "var(--warn)" : "var(--border-strong)"}`,
          background: "var(--surface)",
          color: phase === "done" ? "var(--ok)" : phase === "retry" ? "var(--warn)" : "var(--text)",
        }}
      >
        {phase === "busy" ? "…" : <Icon d={phase === "done" ? ICON_CHECK : ICON_COPY} size={16} />}
        {phase === "busy" ? null : "复制全部"}
      </button>
      {toasts}
    </>
  );
}

/** 手机版：复制持有人信息。逻辑跟电脑版点资源名是同一份（useHolderCopy） */
function HolderCopyButton({ resourceId, orderId, name }: { resourceId: string; orderId: string; name: string }) {
  const { phase, copy, toasts } = useHolderCopy(`resource=${encodeURIComponent(resourceId)}&order=${encodeURIComponent(orderId)}`, name, "再点一下复制按钮");
  return (
    <>
      <button
        type="button"
        aria-label={`复制 ${name} 的信息`}
        title={phase === "retry" ? "再点一下复制" : "复制持有人信息"}
        onClick={copy}
        disabled={phase === "busy"}
        style={{
          ...ICON_BTN,
          border: `1px solid ${phase === "retry" ? "var(--warn)" : "var(--border-strong)"}`,
          background: "var(--surface)",
          color: phase === "done" ? "var(--ok)" : phase === "retry" ? "var(--warn)" : "var(--text)",
        }}
      >
        {phase === "busy" ? "…" : <Icon d={phase === "done" ? ICON_CHECK : ICON_COPY} />}
      </button>
      {toasts}
    </>
  );
}
