-- 需求表多记一类：群里有人发了「加群二维码」（2026-12-01）。
--
--
-- 放同一张表、加一列 kind，不另开表：要的东西几乎一样（群、发言人、原文、群里时间、截图文件名），
-- 去重（dedup_key）、跟进状态、改动记录（log_change）、群名单的外键都直接沿用。
-- 加群的那几条类型 / 地点 / 日期 / 人数空着（item_type = 'unknown'、dates = '{}'、男女 0），本来就允许。
--
-- 默认 'request'：老数据、还没升级的采集 Mac 送来的不带 kind，照旧算需求。
alter table chat_requests add column if not exists kind text not null default 'request'
  check (kind in ('request', 'group_qr'));
