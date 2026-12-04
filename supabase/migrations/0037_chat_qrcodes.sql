-- **只记「有人发了二维码」这件事，二维码里是什么一概不读**：不解码、不存链接、不存图里的字。
-- 采集 Mac 用 macOS Vision 只判断「这块是不是二维码」，二维码可能是加群码、收款码、个人名片，
-- 解出来就成了替人存别人的收款账号 / 账号，没必要也不该拿。要看是什么，去那台 Mac 上看截图。
--
--
-- 图不上传：screenshot 是采集 Mac 上整张截图的文件名，crop 是裁出来的二维码小图的文件名，
-- 都只存在那台 Mac 上。这里只是让人知道去找哪个文件。
--
--
-- 老客户提示照需求的口径现算（lib/chatRequests.ts 的 matchRequestPerson），不存 person_id。
-- 群删了记录留着：group_id 置空，group_name 里还有当时的群名（跟 0031 一样）。
create table chat_qrcodes (
  id uuid primary key default gen_random_uuid(),
  dedup_key text not null unique,
  group_name text not null,
  group_id uuid references chat_groups (id) on delete set null,
  sender text,
  sent_at text,
  sent_time timestamptz,
  captured_at timestamptz,
  screenshot text,
  crop text,
  qr_version text,
  -- 处理状态：new 新的 / handled 处理了 / ignored 不管。谁改的看改动记录
  status text not null default 'new' check (status in ('new', 'handled', 'ignored')),
  admin_note text,
  created_at timestamptz not null default now()
);

create index chat_qrcodes_status_created_idx on chat_qrcodes (status, created_at desc);

alter table chat_qrcodes enable row level security;

create trigger log_change after insert or update or delete on chat_qrcodes
  for each row execute function log_change();
