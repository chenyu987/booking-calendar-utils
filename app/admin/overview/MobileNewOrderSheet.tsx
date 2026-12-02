"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { autoTotal, defaultDayPrice, type DayPrices } from "@/lib/pricing";
import { DATE_INPUT_MAX, dateRangeToArray } from "@/lib/dates";
import { parseCount } from "@/lib/party";
import { LOCATION_OPTIONS } from "@/lib/locations";
import { itemModeLocationBlock, type ItemMode } from "@/lib/itemMode";
import { refetchOrRefresh } from "./liveData";
import { primaryBtn } from "./MobileOrderSheet";
import type { Admin } from "@/lib/admins";
import { isImeEnter } from "@/lib/ime";

// 排期总览手机版：右下角「＋」弹出来的建单面板。
//
// 桌面上是在日历上拖一段空白建单（NewOrderSelector），手机上拖不了，改成填表：日期两个框
// （默认选中的那天），其余字段、预填单价 / 算总价的规矩、「没选当前身份 / 地点跟 Alpha·Beta 开关对不上
// 不给建」都照桌面那个弹窗 —— 写库也是同一条路（create-order），校验在服务端。
// 建完只拉这一单合进来，跳到它开始那天、直接打开它的详情（接着就能分配）。

export default function MobileNewOrderSheet({
  initialDay,
  admins,
  adminId,
  itemMode,
  dayPrices,
  onClose,
  onCreated,
}: {
  initialDay: string;
  /** 「记到谁名下」下拉的选项 */
  admins: Admin[];
  /** 当前身份：「记到谁名下」默认选它，建单时可以改（跟桌面弹窗一样） */
  adminId: string | null;
  itemMode: ItemMode;
  dayPrices: DayPrices;
  onClose: () => void;
  onCreated: (orderId: string, startDay: string) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [start, setStart] = useState(initialDay);
  const [end, setEnd] = useState(initialDay);
  const [male, setMale] = useState("");
  const [female, setFemale] = useState("");
  const [perDay, setPerDay] = useState("");
  const [perDayTouched, setPerDayTouched] = useState(false);
  const [total, setTotal] = useState("");
  const [totalTouched, setTotalTouched] = useState(false);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const imeEnterAt = useRef(0);
  // 记到谁名下：默认当前身份，可以改。null = 没改过，跟着当前身份
  const [pickedAdmin, setPickedAdmin] = useState<string | null>(null);
  const providerAdmin = pickedAdmin ?? adminId;
  const providerAdminName = admins.find((a) => a.id === providerAdmin)?.name ?? null;

  // 面板开着时底下那页别跟着滚；关掉还原
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // 单价没自己填过：按地点（地点没填按 Alpha / Beta 开关）预填设置里的默认价（跟桌面弹窗一样）
  useEffect(() => {
    if (perDayTouched) return;
    const d = defaultDayPrice(location, itemMode, dayPrices);
    setPerDay(d === null ? "" : String(d));
  }, [location, itemMode, dayPrices, perDayTouched]);

  // 总价没自己改过：单价 × 天数 × 人数
  const dayCount = start && end && end >= start ? dateRangeToArray(start, end).length : 0;
  useEffect(() => {
    if (totalTouched) return;
    setTotal(autoTotal(perDay, dayCount, parseCount(male) + parseCount(female)) ?? "");
  }, [totalTouched, perDay, dayCount, male, female]);

  const blockedBy = !providerAdminName
    ? "选一下是谁的客人"
    : !start || !end
      ? "日期没填"
      : end < start
        ? "结束日期比开始日期早"
        : !name.trim()
          ? "客人昵称没填"
          : (itemModeLocationBlock(location, itemMode) ?? "");

  async function submit() {
    if (blockedBy || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/admin/overview/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: name.trim(),
          location: location.trim(),
          note: note.trim(),
          male_count: parseCount(male),
          female_count: parseCount(female),
          demand_days: dateRangeToArray(start, end),
          amount: total.trim(),
          admin_id: providerAdmin ?? "",
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || typeof body.id !== "string") throw new Error(body.error ?? `HTTP ${res.status}`);
      await refetchOrRefresh({ orders: [body.id] }, () => router.refresh());
      onCreated(body.id, start);
    } catch (e: any) {
      setError(`建单失败：${e?.message ?? e}`);
      setSubmitting(false);
    }
  }

  return (
    <div data-m-new style={{ position: "fixed", inset: 0, zIndex: 950, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.4)" }} />
      <form
        // 输入法上屏的回车（lib/ime.ts）不是提交：浏览器自带的「输入框里回车 = 提交」紧跟着就来，记一笔让 onSubmit 扔掉
        onKeyDown={(e) => {
          if (isImeEnter(e.nativeEvent)) imeEnterAt.current = Date.now();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (Date.now() - imeEnterAt.current < 300) return;
          submit();
        }}
        style={{
          position: "relative",
          maxHeight: "92vh",
          overflowY: "auto",
          background: "var(--bg)",
          borderRadius: "14px 14px 0 0",
          padding: "8px 16px calc(16px + env(safe-area-inset-bottom))",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ width: 40, height: 4, borderRadius: 2, background: "var(--border-strong)", margin: "0 auto" }} />
        <div style={{ display: "flex", alignItems: "center" }}>
          <span style={{ fontSize: 19, fontWeight: 600, flex: 1 }}>新建订单</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            style={{ fontSize: 22, lineHeight: 1, padding: "4px 8px", border: "none", background: "none", color: "var(--text-muted)" }}
          >
            ×
          </button>
        </div>

        <Field label="客人（昵称）">
          <input name="customer_name" value={name} onChange={(e) => setName(e.target.value)} style={input} autoComplete="off" />
        </Field>
        <Field label="地点">
          <input
            name="location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            list="m-location-options"
            style={input}
            autoComplete="off"
            autoCapitalize="none"
          />
          <datalist id="m-location-options">
            {LOCATION_OPTIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.hint}
              </option>
            ))}
          </datalist>
        </Field>
        <div style={{ display: "flex", gap: 10 }}>
          <Field label="开始" flex>
            <input
              type="date"
              name="start"
              max={DATE_INPUT_MAX}
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                // 结束跟着挪，别留个比开始还早的结束日
                if (end < e.target.value) setEnd(e.target.value);
              }}
              style={input}
            />
          </Field>
          <Field label="结束" flex>
            <input type="date" name="end" value={end} min={start} max={DATE_INPUT_MAX} onChange={(e) => setEnd(e.target.value)} style={input} />
          </Field>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <Field label="男" flex>
            <input name="male" inputMode="numeric" value={male} onChange={(e) => setMale(e.target.value)} placeholder="0" style={input} />
          </Field>
          <Field label="女" flex>
            <input name="female" inputMode="numeric" value={female} onChange={(e) => setFemale(e.target.value)} placeholder="0" style={input} />
          </Field>
          <Field label="每人每天 $" flex>
            <input
              name="per_day"
              inputMode="decimal"
              value={perDay}
              onChange={(e) => {
                setPerDay(e.target.value);
                setPerDayTouched(true);
                setTotalTouched(false);
              }}
              style={input}
            />
          </Field>
        </div>
        <Field label={`总价 $${dayCount ? `（${dayCount} 天）` : ""}`}>
          <input
            name="amount"
            inputMode="decimal"
            value={total}
            onChange={(e) => {
              setTotal(e.target.value);
              setTotalTouched(true);
            }}
            style={input}
          />
        </Field>
        <Field label="备注">
          <textarea name="note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} style={{ ...input, resize: "vertical" }} />
        </Field>

        <Field label="谁的客人">
          <select value={providerAdminName ? providerAdmin! : ""} onChange={(e) => e.target.value && setPickedAdmin(e.target.value)} style={input}>
            {!providerAdminName && (
              <option value="" disabled>
                选一个
              </option>
            )}
            {admins.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>

        {error && <div style={{ color: "var(--danger)", fontSize: 14 }}>{error}</div>}
        {blockedBy && <div style={{ fontSize: 13, color: "var(--warn)" }}>{blockedBy}</div>}
        <button type="submit" disabled={!!blockedBy || submitting} style={{ ...primaryBtn, opacity: blockedBy || submitting ? 0.4 : 1 }}>
          {submitting ? "建单中…" : "创建"}
        </button>
      </form>
    </div>
  );
}

// 16px：iOS 上小于 16 的输入框一点进去整页自动放大
const input: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  fontSize: 16,
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid var(--border-strong)",
  background: "var(--surface)",
  color: "var(--text)",
};

function Field({ label, flex, children }: { label: string; flex?: boolean; children: React.ReactNode }) {
  return (
    <label style={{ display: "block", flex: flex ? 1 : undefined, minWidth: 0 }}>
      <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>{label}</div>
      {children}
    </label>
  );
}
