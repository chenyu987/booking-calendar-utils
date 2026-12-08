"use client";

import { useEffect, useRef, useState } from "react";
import { historyStats, type HistoryEntry, type CustomerHistory } from "@/lib/customerHistory";
import { statusColor } from "@/lib/orderStatus";
import { useSheetDrag } from "./useSheetDrag";
import { loadCustomerHistory } from "./CustomerHistoryHover";
import { suppressSelection } from "./suppressSelection";

// 排期总览手机版：**长按**一张单子卡片，从底下弹出这个客人以前的单子（2026-12-08 用户要的）。
// 电脑上是鼠标停在名字上浮出来（CustomerHistoryHover）；手机没有悬停，点一下已经是「打开详情」，所以用长按。
//
// 数据跟电脑那个浮层是同一份（customer-history 路由 + lib/customerHistory.ts），连缓存都共用（loadCustomerHistory）。
// 手机上地方是整个屏幕宽，所以不只是列表：顶上加一排小结（用过几单 / 共几天 / 常去哪），
// 下面按季分组的时间线，每单一个状态色的圆点，跟单子卡片左边那道色条是同一个颜色。
// 外壳（遮罩、圆角、拖住往下滑收起）照抄 MobileOrderSheet，两个面板一个手感。

export default function MobileCustomerHistorySheet({
  customerId,
  orderId,
  name,
  current,
  onClose,
  onOpenOrder,
}: {
  customerId: string;
  /** 长按的是哪一单：自己不列，「这单之后」按它算 */
  orderId: string;
  name: string;
  /** 「12/13 ns · 1女」：标题底下提一句是从哪一单点进来的 */
  current: string;
  onClose: () => void;
  /** 底下「打开这一单」：换成详情面板 */
  onOpenOrder: () => void;
}) {
  const [state, setState] = useState<
    { kind: "loading" } | { kind: "error"; message: string } | { kind: "ok"; data: CustomerHistory }
  >({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setState({ kind: "loading" });
    loadCustomerHistory(customerId, orderId).then(
      (data) => live && setState({ kind: "ok", data }),
      (e) => live && setState({ kind: "error", message: String(e?.message ?? e) })
    );
    return () => {
      live = false;
    };
  }, [customerId, orderId, attempt]);

  // 底下那页别跟着滚。撤销点：卸载时还原（同 MobileOrderSheet）
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const panelRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  useSheetDrag(panelRef, backdropRef, onClose);

  // 长按弹出来的时候手指还按在屏幕上，iOS 自己的长按（~500ms）接着走完：落在面板上就选中面板里的字，
  // 落在遮罩上就把底下整页全选、弹「拷贝 / 查询」，选区一拖还把 fixed 的整层带歪（2026-12-08 两轮截图）。
  // 面板开着的时候整页都不许选字，见 suppressSelection.ts
  useEffect(() => suppressSelection(), []);

  return (
    <div
      data-m-history={orderId}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 950,
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        WebkitTouchCallout: "none",
        WebkitUserSelect: "none",
        userSelect: "none",
      }}
    >
      <div ref={backdropRef} onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,.4)" }} />
      <div
        ref={panelRef}
        data-m-sheet-panel
        style={{
          position: "relative",
          maxHeight: "80vh",
          overscrollBehaviorY: "contain",
          overflowY: "auto",
          background: "var(--bg)",
          borderRadius: "14px 14px 0 0",
          padding: "8px 16px calc(16px + env(safe-area-inset-bottom))",
          boxShadow: "0 -4px 20px rgba(0,0,0,.2)",
        }}
      >
        <div style={{ width: 40, height: 4, borderRadius: 2, background: "var(--border-strong)", margin: "0 auto 12px" }} />

        {/* 标题：名字 + 老客户 / 新客户的牌子，底下一行是从哪一单点进来的 */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span style={{ fontSize: 19, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>
            {name || "（没名字）"}
          </span>
          {state.kind === "ok" && <Badge data={state.data} />}
        </div>
        <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 2 }}>这一单　{current}</div>

        <div style={{ marginTop: 14 }}>
          {state.kind === "loading" && <Skeleton />}
          {state.kind === "error" && (
            <div style={{ padding: "18px 0", textAlign: "center", fontSize: 14 }}>
              <div style={{ color: "var(--danger)", marginBottom: 10 }}>没拿到历史：{state.message}</div>
              <button type="button" onClick={() => setAttempt((n) => n + 1)} style={secondaryBtn}>
                再试一次
              </button>
            </div>
          )}
          {state.kind === "ok" && <Body data={state.data} />}
        </div>

        <button type="button" data-m-history-open onClick={onOpenOrder} style={{ ...secondaryBtn, width: "100%", marginTop: 16 }}>
          打开这一单
        </button>
      </div>
    </div>
  );
}

const secondaryBtn: React.CSSProperties = {
  padding: "11px 16px",
  borderRadius: 10,
  border: "1px solid var(--border-strong)",
  background: "var(--surface)",
  color: "var(--text)",
  fontSize: 15,
  fontWeight: 500,
};

function Badge({ data }: { data: CustomerHistory }) {
  const [text, color] =
    data.pastActive > 0
      ? ["老客户", "var(--ok)"]
      : data.total === 0
        ? ["新客户", "var(--link)"]
        : ["没真用过", "var(--text-muted)"];
  return (
    <span
      style={{
        flexShrink: 0,
        fontSize: 12,
        fontWeight: 600,
        padding: "2px 8px",
        borderRadius: 999,
        color,
        border: `1px solid ${color}`,
      }}
    >
      {text}
    </span>
  );
}

function Body({ data }: { data: CustomerHistory }) {
  if (data.total === 0) {
    return (
      <div style={{ padding: "22px 0 6px", textAlign: "center", color: "var(--text-muted)", fontSize: 14 }}>
        第一次来，除了这一单没有别的单子
      </div>
    );
  }
  const s = historyStats(data);
  return (
    <>
      {/* 小结：三格。没真用过的话前两格是 0，第三格写「—」 */}
      <div style={{ display: "flex", gap: 6 }}>
        <Stat label="以前用过" value={String(data.pastActive)} unit="单" />
        <Stat label="一共" value={String(s.pastDays)} unit="天" />
        <Stat label="常去" value={s.topLocation ?? "—"} />
      </div>
      {s.last && (
        <div style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 8 }}>
          上次　<span style={{ color: "var(--text)" }}>{s.last.label}</span>
        </div>
      )}

      {data.seasons.map((g) => (
        <section key={g.season.key} style={{ marginTop: 16 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: "var(--text-muted)",
              paddingBottom: 4,
              marginBottom: 6,
              borderBottom: "1px solid var(--border)",
            }}
          >
            {g.season.label}
            <span style={{ fontWeight: 400 }}>　{g.entries.length} 单</span>
          </div>
          {g.entries.map((e, i) => (
            <Entry key={e.orderId} e={e} last={i === g.entries.length - 1} />
          ))}
        </section>
      ))}
    </>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div
      style={{
        flex: "1 1 0",
        minWidth: 0,
        padding: "8px 10px",
        borderRadius: 11,
        background: "var(--surface)",
        border: "1px solid var(--border)",
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 500, color: "var(--text-muted)", marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {value}
        {unit && <span style={{ fontSize: 12, fontWeight: 500, color: "var(--text-muted)", marginLeft: 2 }}>{unit}</span>}
      </div>
    </div>
  );
}

/** 时间线上的一单：左边状态色圆点 + 往下连的竖线，右边两行（日子和地点 / 人数和配的资源） */
function Entry({ e, last }: { e: HistoryEntry; last: boolean }) {
  const c = statusColor(e.status);
  return (
    <div data-m-history-entry style={{ display: "flex", gap: 10, opacity: e.inactive ? 0.55 : 1 }}>
      <div style={{ width: 12, flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center" }}>
        <span
          style={{
            width: 10,
            height: 10,
            marginTop: 5,
            borderRadius: "50%",
            background: e.inactive ? "transparent" : c.border,
            border: `2px solid ${c.border}`,
            boxSizing: "border-box",
            flexShrink: 0,
          }}
        />
        {!last && <span style={{ flex: 1, width: 2, background: "var(--border)", marginTop: 3 }} />}
      </div>
      <div style={{ flex: 1, minWidth: 0, paddingBottom: last ? 2 : 12 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
          <span
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: 15,
              fontWeight: 600,
              textDecoration: e.inactive ? "line-through" : "none",
            }}
          >
            {e.label}
          </span>
          {e.later && <span style={{ fontSize: 11, color: "var(--warn)", whiteSpace: "nowrap" }}>这单之后</span>}
          <span
            style={{
              fontSize: 11,
              padding: "0 6px",
              borderRadius: 4,
              border: `1px solid ${c.border}`,
              background: c.bg,
              color: c.text,
              whiteSpace: "nowrap",
            }}
          >
            {e.statusLabel}
          </span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4, marginTop: 4, fontSize: 13 }}>
          <span style={{ color: "var(--text-muted)", marginRight: 2 }}>{e.party}</span>
          {e.cards.length === 0 ? (
            <span style={{ color: "var(--text-faint)" }}>· 没分配</span>
          ) : (
            e.cards.map((card, i) => (
              <span
                key={i}
                style={{
                  padding: "1px 7px",
                  borderRadius: 999,
                  background: "var(--surface-2)",
                  border: "1px solid var(--border)",
                  whiteSpace: "nowrap",
                }}
              >
                {card.gender === "male" ? "♂ " : card.gender === "female" ? "♀ " : ""}
                {card.holder}
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function Skeleton() {
  const bar = (w: string, h = 12): React.CSSProperties => ({
    width: w,
    height: h,
    borderRadius: 6,
    background: "var(--surface-2)",
    border: "1px solid var(--border)",
  });
  return (
    <div data-m-history-loading style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 6 }}>
        <div style={{ ...bar("33%", 52), borderRadius: 11 }} />
        <div style={{ ...bar("33%", 52), borderRadius: 11 }} />
        <div style={{ ...bar("33%", 52), borderRadius: 11 }} />
      </div>
      <div style={bar("55%")} />
      <div style={bar("80%")} />
      <div style={bar("45%")} />
    </div>
  );
}
