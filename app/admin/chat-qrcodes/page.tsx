import Link from "next/link";
import MobileScroll from "@/app/admin/MobileScroll";
import { supabase } from "@/lib/supabase";
import { DISPLAY_COLUMNS, displayName } from "@/lib/person";
import { matchRequestPerson } from "@/lib/chatRequests";
import {
  QR_STATUSES,
  QR_STATUS_LABEL,
  keepQrcode,
  parseQrFilters,
  qrFiltersQuery,
  qrSender,
  type QrStatus,
} from "@/lib/chatQrcodes";
import {
  buttonStyle,
  helpTextStyle,
  pageTitleStyle,
  segActiveStyle,
  segStyle,
  selectStyle,
  tableStyle,
  tdStyle,
  thStyle,
} from "@/lib/adminStyles";
import LocalTime from "../history/LocalTime";
import FilterForm from "../orders/FilterForm";
import { BULK_FORM, BulkControls, SelectAll } from "../chat-requests/BulkSelect";
import { bulkUpdateQrcodes, updateQrcode } from "./actions";

export const dynamic = "force-dynamic";

const FETCH_LIMIT = 2000;
const PAGE_SIZE = 300;

export default async function ChatQrcodesPage(props: { searchParams: Promise<Record<string, string | undefined>> }) {
  const searchParams = await props.searchParams;
  const filters = parseQrFilters(searchParams);
  const backQs = qrFiltersQuery(filters);

  const [{ data: rows, error }, { data: groups }] = await Promise.all([
    supabase
      .from("chat_qrcodes")
      .select("id, group_id, group_name, sender, sent_at, sent_time, captured_at, screenshot, crop, status, created_at")
      .order("created_at", { ascending: false })
      .limit(FETCH_LIMIT),
    supabase.from("chat_groups").select("id, name, active").order("created_at"),
  ]);
  const groupName = new Map((groups ?? []).map((g: any) => [g.id, g.name as string]));

  const matching = (rows ?? []).filter((r: any) => keepQrcode(r, filters));
  const count = (s: QrStatus | "all") => (s === "all" ? matching.length : matching.filter((r: any) => r.status === s).length);
  const shown = matching.filter((r: any) => filters.status === "all" || r.status === filters.status).slice(0, PAGE_SIZE);

  // 老客户提示：跟需求同一个口径（matchRequestPerson，现算不存），只查这一页出现过的名字
  const senders = [...new Set(shown.map((r: any) => qrSender(r.sender)).filter((s): s is string => !!s))];
  const people: any[] = [];
  if (senders.length) {
    const [byName, byId] = await Promise.all([
      supabase.from("people").select(`id, ${DISPLAY_COLUMNS}`).in("chat_name", senders),
      supabase.from("people").select(`id, ${DISPLAY_COLUMNS}`).in("chat_id", senders),
    ]);
    const seen = new Set<string>();
    for (const p of [...(byName.data ?? []), ...(byId.data ?? [])]) {
      if (!seen.has(p.id)) people.push(p), seen.add(p.id);
    }
  }

  const tabs: (QrStatus | "all")[] = [...QR_STATUSES, "all"];

  return (
    <main>
      <h1 style={pageTitleStyle}>QR 群里的二维码</h1>
      <p style={helpTextStyle}>
        Collector 在群聊截图里认出有人发了二维码。只记谁发的、什么时候、哪个群，<b>二维码里是什么不读</b>；
        截图和裁出来的小图只在采集 Mac 上，下面是文件名，要看去那台机器上找。抓哪些群在
        <Link href="/admin/chat-requests?groups=open">需求页的群名单</Link>里管。
      </p>

      <div style={{ display: "flex", gap: 6, margin: "12px 0", flexWrap: "wrap" }}>
        {tabs.map((s) => (
          <Link
            key={s}
            href={`/admin/chat-qrcodes${qrFiltersQuery(filters, { status: s })}`}
            style={{ ...(s === filters.status ? segActiveStyle : segStyle), textDecoration: "none" }}
          >
            {s === "all" ? "全部" : QR_STATUS_LABEL[s]} {count(s)}
          </Link>
        ))}
      </div>

      <FilterForm
        action="/admin/chat-qrcodes"
        style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", margin: "8px 0" }}
      >
        {filters.status !== "new" && <input type="hidden" name="status" value={filters.status} />}
        <select name="group" defaultValue={filters.group} style={selectStyle}>
          <option value="">所有群</option>
          {(groups ?? []).map((g: any) => (
            <option key={g.id} value={g.id}>
              {g.name}
              {g.active ? "" : "（停抓）"}
            </option>
          ))}
          <option value="none">没挂到群上的</option>
        </select>
        {filters.group && (
          <Link href={`/admin/chat-qrcodes${qrFiltersQuery(filters, { group: "" })}`} style={helpTextStyle}>
            清空筛选
          </Link>
        )}
      </FilterForm>

      {searchParams.error === "bad" && <p style={{ color: "crimson" }}>没存上：状态不对，刷新一下再试</p>}
      {searchParams.error === "none_selected" && <p style={{ color: "crimson" }}>没勾选任何记录</p>}
      {searchParams.bulk && <p style={helpTextStyle}>已批量改了 {Number(searchParams.bulk) || 0} 条。</p>}

      {shown.length > 0 && (
        <form id={BULK_FORM} action={bulkUpdateQrcodes} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "8px 0" }}>
          <input type="hidden" name="back" value={backQs} />
          <BulkControls
            options={QR_STATUSES.map((s) => ({ value: s, label: QR_STATUS_LABEL[s] }))}
            selectStyle={selectStyle}
            buttonStyle={buttonStyle}
          />
          <span style={helpTextStyle}>按住 Shift 点另一行，中间的一起勾上；表头的勾选框全选这一页</span>
        </form>
      )}
      {error && <p style={{ color: "crimson" }}>{error.message}</p>}
      {shown.length === 0 && <p style={helpTextStyle}>这里没有二维码记录。</p>}
      {matching.length > PAGE_SIZE && <p style={helpTextStyle}>只显示最新 {PAGE_SIZE} 条，用上面的筛选缩小范围。</p>}

      {shown.length > 0 && (
        <MobileScroll minWidth={900}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>
                  <SelectAll />
                </th>
                <th style={thStyle}>群</th>
                <th style={thStyle}>发言人</th>
                <th style={thStyle}>发送时间</th>
                <th style={thStyle}>截图 / 小图</th>
                <th style={thStyle}>状态</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r: any) => {
                const sender = qrSender(r.sender);
                const who = sender ? matchRequestPerson(sender, people) : null;
                const nowName = r.group_id ? groupName.get(r.group_id) : null;
                return (
                  <tr key={r.id}>
                    <td style={tdStyle}>
                      <input type="checkbox" name="ids" value={r.id} form={BULK_FORM} aria-label="选中这条" />
                    </td>
                    <td style={tdStyle}>
                      {nowName ?? r.group_name}
                      {nowName && nowName !== r.group_name && <div style={helpTextStyle}>当时叫：{r.group_name}</div>}
                    </td>
                    <td style={tdStyle}>
                      {sender ? <div style={{ fontWeight: 500 }}>{sender}</div> : <span style={helpTextStyle}>没认出</span>}
                      {who && <div style={helpTextStyle}>老客户：{displayName(who)}</div>}
                    </td>
                    <td style={{ ...tdStyle, whiteSpace: "nowrap" }}>
                      {r.sent_time ? <LocalTime iso={r.sent_time} /> : r.sent_at || <span style={helpTextStyle}>—</span>}
                      {r.sent_time && r.sent_at && <div style={helpTextStyle}>群里写的：{r.sent_at}</div>}
                      <div style={helpTextStyle}>
                        抓到 <LocalTime iso={r.captured_at ?? r.created_at} />
                      </div>
                    </td>
                    <td style={{ ...tdStyle, fontSize: 13, wordBreak: "break-all", maxWidth: 320 }}>
                      <div>{r.screenshot || <span style={helpTextStyle}>—</span>}</div>
                      {r.crop && <div style={helpTextStyle}>小图：{r.crop}</div>}
                    </td>
                    <td style={tdStyle}>
                      <form action={updateQrcode} style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="back" value={backQs} />
                        <select name="status" defaultValue={r.status} style={selectStyle}>
                          {QR_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {QR_STATUS_LABEL[s]}
                            </option>
                          ))}
                        </select>
                        <button type="submit" style={buttonStyle}>
                          保存
                        </button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </MobileScroll>
      )}
    </main>
  );
}
