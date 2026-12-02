import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { parseSeasonKey } from "@/lib/season";
import { dateRangeToArray } from "@/lib/dates";
import { lastYearRange } from "@/lib/daySummary";

// 日子浮层（DayHoverCard）里「去年同期」那几行要的去年的单。
//
//
// 不在这儿筛：筛选在浏览器里（地址栏，切了不回服务端），浏览器拿到以后跟今年的单走同一个 orderMatchesFilter。
// /admin 下的路由由 middleware 拦着，没登录管理员进不来。

const LAST_YEAR_SELECT = "demand_days, amount, status, male_count, female_count, location, admin_id";

export async function GET(req: NextRequest) {
  const season = parseSeasonKey(req.nextUrl.searchParams.get("season"));
  if (!season) return NextResponse.json({ error: "season 不对" }, { status: 400 });
  const { from, to } = lastYearRange(season);
  const { data, error } = await supabase
    .from("orders")
    .select(LAST_YEAR_SELECT)
    .overlaps("demand_days", dateRangeToArray(from, to));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ orders: data ?? [] });
}
