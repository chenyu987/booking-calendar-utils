-- 客人固定一个收款账户（2026-12-06）。
--
-- 排期总览「复制付款信息」给客人发付款方式。一个客人永远只看到我们一个账户，不用每单换一个
-- （用户定的）。所以「这位客人用哪家」记在客人身上，不记在单子上，也不记在浏览器里。
--
-- 存的是「信息」那份 Google Doc 里那一段的银行名（Chase、TD Bank…）。账号本身不进库，
-- 照旧每次从文档读。美元和加元各一列：同一个客人可能既去 locaj 又去别的地点。
-- 文档里那家删了或改了名，对不上就重新分一个（app/admin/payment-info/route.ts）。
-- 新分配挑「现在用它的客人最少」的那家，不另存轮换计数（数一下就有）。
alter table customers add column if not exists pay_usd text;
alter table customers add column if not exists pay_cad text;
