"use client";

import { useLayoutEffect, useMemo, useState } from "react";
import HolderAvatar from "./HolderAvatar";
import { ErrorToast, useAssignCall } from "./AssignActions";
import { mobileCandidateOrder, type NameCandidate } from "@/lib/assignPanel";
import { sortChronologically, toBookingRuns, type Booking } from "@/lib/booking";

// 左边资源栏**收起**时点一单：分配的候选浮在这单旁边，点一下就配上，不用去展开左边那一长列
// （2026-12-11 用户要的：「就在旁边出现一个可以选分配的很近的栏，直接点点点」）。
//
// 排法跟手机分配面板同一份（mobileCandidateOrder：★★ → ★ → 没星、每档年龄从小到大），默认列 12 张、多的「展开」——
// 都是「一眼只看得到一小块」的地方。候选数据跟浮动条「打名字分配」是同一份（nameCandidates），
// 分配走同一个 route（useAssignCall），服务端校验一条不少。
//
// 位置：贴着编辑框右边，右边放不下就放左边；跟着日历滚动重新量（position: fixed）。
// data-quick-assign：InstantAssign 判断「点到外面就退出分配态」时跳过它

const LIMIT = 12;
const WIDTH = 260;
const GAP = 8;

export default function QuickAssignPopover({
  orderId,
  need,
  candidates,
  resourceOf,
  bookingsOf,
  today,
}: {
  orderId: string;
  need: { maleFilled: number; femaleFilled: number; maleGap: number; femaleGap: number };
  candidates: NameCandidate[];
  /** 资源本身（照片、生日） */
  resourceOf: (resourceId: string) => any;
  /** 这个资源排过哪些日子、去的哪个地点（画「线路」） */
  bookingsOf: (resourceId: string) => Booking[];
  today: string;
}) {
  const { pending, error, dismiss, run } = useAssignCall();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sex, setSex] = useState<"" | "男" | "女">("");
  const [expanded, setExpanded] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);

  const ordered = useMemo(() => mobileCandidateOrder(candidates), [candidates]);
  // hint 第一段就是「男」/「女」（nameCandidates 拼的）。没有搜索框：要搜去浮动条打名字（2026-12-11 用户让去掉）
  const shown = ordered.filter((c) => !sex || c.hint.startsWith(sex));
  const visible = expanded ? shown : shown.slice(0, LIMIT);
  const bothSexes = need.maleGap > 0 && need.femaleGap > 0;

  // 贴着编辑框量位置。日历自己滚（CalendarScroller），所以 scroll 要在捕获阶段听，任何一层滚都重量
  useLayoutEffect(() => {
    let raf = 0;
    const measure = () => {
      const el = document.querySelector(`[data-assign-editor="${CSS.escape(orderId)}"]`);
      if (!el) return setPos(null);
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const left = r.right + GAP + WIDTH <= vw - GAP ? r.right + GAP : Math.max(GAP, r.left - GAP - WIDTH);
      const top = Math.min(Math.max(GAP, r.top), vh - 240);
      setPos({ left, top, maxHeight: vh - top - GAP });
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    // 编辑框刚 portal 进去那一下可能还没量到，补一帧
    schedule();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [orderId]);

  if (need.maleGap <= 0 && need.femaleGap <= 0) return null;
  if (!pos) return null;

  const gapText = [
    need.maleGap + need.maleFilled > 0 ? `男${need.maleFilled}/${need.maleFilled + need.maleGap}` : "",
    need.femaleGap + need.femaleFilled > 0 ? `女${need.femaleFilled}/${need.femaleFilled + need.femaleGap}` : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      {error && <ErrorToast message={error} onClose={dismiss} />}
      <div
        data-quick-assign={orderId}
        style={{
          position: "fixed",
          left: pos.left,
          top: pos.top,
          width: WIDTH,
          maxHeight: pos.maxHeight,
          zIndex: 40,
          display: "flex",
          flexDirection: "column",
          boxSizing: "border-box",
          background: "var(--surface)",
          border: "1px solid var(--border-strong)",
          borderRadius: 8,
          boxShadow: "0 6px 24px rgba(0,0,0,.14)",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "8px 10px 6px", display: "flex", flexDirection: "column", gap: 6, borderBottom: "1px solid var(--border)" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>分配</span>
            <span style={{ fontSize: 12, color: "var(--warn)" }}>{gapText}</span>
            <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--text-faint)" }}>{candidates.length} 张能配</span>
          </div>
          {bothSexes && (
            <div style={{ display: "flex", gap: 4 }}>
              {(["", "男", "女"] as const).map((x) => (
                <button
                  key={x || "all"}
                  type="button"
                  onClick={() => setSex(x)}
                  style={{
                    fontSize: 11,
                    padding: "2px 10px",
                    borderRadius: 999,
                    border: "1px solid var(--border)",
                    background: sex === x ? "var(--solid-bg)" : "var(--surface)",
                    color: sex === x ? "var(--on-solid)" : "var(--text-muted)",
                    cursor: "pointer",
                  }}
                >
                  {x ? `${x}资源` : "全部"}
                </button>
              ))}
            </div>
          )}
        </div>
        <div style={{ overflowY: "auto", padding: 4 }}>
          {shown.length === 0 && (
            <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "10px 8px" }}>
              没有能配的资源
            </div>
          )}
          {visible.map((c) => {
            const s = resourceOf(c.id);
            return (
              <button
                key={c.id}
                type="button"
                data-quick-candidate={c.name}
                aria-label={`配这单：${c.name}`}
                disabled={pending}
                onClick={() => {
                  setBusyId(c.id);
                  run({ order_id: orderId, resource_id: c.id, op: "add" });
                }}
                className="quick-assign-row"
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "5px 6px",
                  border: "none",
                  borderRadius: 6,
                  background: pending && busyId === c.id ? "var(--surface-2)" : "transparent",
                  color: "var(--text)",
                  textAlign: "left",
                  cursor: pending ? "default" : "pointer",
                  opacity: pending && busyId !== c.id ? 0.5 : 1,
                }}
              >
                <HolderAvatar path={s?.holder_photo_path} name={c.name} />
                <HolderLines name={c.name} dob={s?.holder_date_of_birth ?? null} bookings={bookingsOf(c.id)} today={today} />
                {pending && busyId === c.id ? (
                  <span style={{ fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}>分配中…</span>
                ) : (
                  // 跟资源清单一样：★★ = 这个客人租过这个资源，★ = 推荐
                  c.stars > 0 && <span style={{ color: "var(--warn)", fontSize: 13, flexShrink: 0 }}>{c.stars === 2 ? "★★" : "★"}</span>
                )}
              </button>
            );
          })}
          {shown.length > LIMIT && (
            <button
              type="button"
              onClick={() => setExpanded((x) => !x)}
              style={{
                width: "100%",
                fontSize: 12,
                color: "var(--text-muted)",
                background: "none",
                border: "none",
                padding: "6px 0",
                cursor: "pointer",
              }}
            >
              {expanded ? "收起" : `展开剩下 ${shown.length - LIMIT} 张`}
            </button>
          )}
        </div>
      </div>
      {/* 悬停那一行浅一层底色。:hover 只能写 CSS；走 dangerouslySetInnerHTML（CLAUDE.md） */}
      <style dangerouslySetInnerHTML={{ __html: ".quick-assign-row:not(:disabled):hover{background:var(--surface-2)!important}" }} />
    </>
  );
}

// 名字 + 生日一行，底下一行是这个资源的「线路」：排过哪些日子、去的哪个地点（lib/booking.ts，
// 跟资源清单、手机分配同一份算法），过去的淡一点；太长就横着滑，默认停在最右边 = 最近那次
function HolderLines({ name, dob, bookings, today }: { name: string; dob: string | null; bookings: Booking[]; today: string }) {
  const runs = sortChronologically(toBookingRuns(bookings, today));
  return (
    <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
      <span style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0, whiteSpace: "nowrap" }}>
        <span style={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
        <span style={{ fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}>
          {dob || <span style={{ color: "var(--text-faint)" }}>生日没填</span>}
        </span>
      </span>
      <span
        data-quick-trace
        ref={(el) => {
          if (el) el.scrollLeft = el.scrollWidth;
        }}
        style={{ fontSize: 11, whiteSpace: "nowrap", overflowX: "auto", scrollbarWidth: "none" }}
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
      </span>
    </span>
  );
}
