-- ============================================================================
-- NutriIndex security hardening — 2026-11-27 (reviewed, NOT auto-executed)
-- ----------------------------------------------------------------------------
-- Closes the live findings in docs/NUTRIINDEX_DATABASE_SECURITY_AUDIT.md:
--   F1  products catalog writable by any authenticated user  (HIGH)
--   F2  users.password plaintext-credential column             (MEDIUM)
--   F3  legacy userId-only ownership rows                       (MEDIUM)
--
-- RUN ORDER (Supabase SQL Editor, one statement block at a time):
--   1. Dashboard -> Database -> Backups -> Download backup.
--   2. Run SECTION 0 audit queries FIRST. Read the output.
--   3. Run SECTION 1 only if the password audit returned 0.
--   4. Run SECTIONS 2-4. They are idempotent.
--   5. Run SECTION 5 verification and confirm the expected output.
--
-- ROLLBACK: policy names are re-created by the original v78.15 script; if a
-- rollback is needed, restore the pre-run backup into a scratch project first,
-- then re-apply only the policies you want. No destructive data delete occurs.
--
-- This file is intentionally NOT executed by backend code. Applying SQL to a
-- production database must be an explicit human action in the Supabase editor.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. PRE-FLIGHT AUDITS (run these first; do not proceed blindly)
-- ---------------------------------------------------------------------------
-- Expect 0. If > 0, export the affected users through a secure channel and
-- rotate those credentials before dropping the column.
select count(*) as non_null_passwords
  from public.users
 where password is not null and password <> '';

-- Count rows that would be repaired by the ownership backfill. Safe to run.
select 'scan_history' as tbl, count(*) as rows_to_backfill from public.scan_history where user_id is null and userId is not null
union all select 'medications', count(*) from public.medications where user_id is null and userId is not null
union all select 'medical_reports', count(*) from public.medical_reports where user_id is null and userId is not null
union all select 'family_members', count(*) from public.family_members where user_id is null and userId is not null
union all select 'subscriptions', count(*) from public.subscriptions where user_id is null and userId is not null
union all select 'payments', count(*) from public.payments where user_id is null and userId is not null;

-- ---------------------------------------------------------------------------
-- 1. F2 — drop the unused plaintext-password column (only after audit = 0)
-- ---------------------------------------------------------------------------
-- Auth is Supabase Auth only. Static code trace found no writer of this column
-- (backend/index.js bcrypt helpers are dead code; frontend never writes it).
alter table public.users drop column if exists password;

-- ---------------------------------------------------------------------------
-- 2. F3 — backfill legacy userId -> user_id (ownership stays with real owner)
-- ---------------------------------------------------------------------------
update public.scan_history    set user_id = userId where user_id is null and userId is not null;
update public.medications     set user_id = userId where user_id is null and userId is not null;
update public.medical_reports set user_id = userId where user_id is null and userId is not null;
update public.family_members  set user_id = userId where user_id is null and userId is not null;
update public.subscriptions   set user_id = userId where user_id is null and userId is not null;
update public.payments        set user_id = userId where user_id is null and userId is not null;

-- ---------------------------------------------------------------------------
-- 3. F1 — products: authenticated clients READ ONLY; service role writes
-- ---------------------------------------------------------------------------
-- The backend catalog sync uses SUPABASE_SERVICE_KEY, which bypasses RLS, so
-- removing these two client policies does not break server-side syncing.
drop policy if exists ni_cat_insert on public.products;
drop policy if exists ni_cat_update on public.products;

-- Keep the existing ni_cat_select policy. If it is absent for any reason,
-- restore read access explicitly (read-only, never write).
do $$
begin
  if not exists (
    select 1 from pg_policies
     where schemaname = 'public' and tablename = 'products' and policyname = 'ni_cat_select'
  ) then
    execute 'create policy "ni_cat_select" on public.products for select to authenticated using (true)';
    raise notice '  + products: ni_cat_select restored (read-only)';
  end if;
end $$;

-- Defence in depth: even if a future script grants table writes to
-- authenticated, RLS now denies INSERT/UPDATE/DELETE because no policy exists.
-- No client DELETE policy existed before; confirm none was introduced.
drop policy if exists ni_cat_delete on public.products;

-- ---------------------------------------------------------------------------
-- 4. F5 (partial) — feedback/support submit-only, no anon SELECT already true
-- ---------------------------------------------------------------------------
-- No schema change here. API-level rate limiting remains the primary spam
-- control. Documented as residual risk in the security audit.

-- ---------------------------------------------------------------------------
-- 5. VERIFICATION — expected output is listed under each query
-- ---------------------------------------------------------------------------
select tablename, policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'public' and tablename = 'products'
 order by policyname;
-- EXPECTED: exactly one row -> ni_cat_select / SELECT / authenticated.

select not exists (
  select 1 from pg_policies
   where schemaname = 'public' and tablename = 'products'
     and cmd in ('INSERT','UPDATE','DELETE')
) as catalog_client_writes_blocked;
-- EXPECTED: true

select exists (
  select 1 from information_schema.columns
   where table_schema = 'public' and table_name = 'users' and column_name = 'password'
) as password_column_still_present;
-- EXPECTED: false

select 'NUTRIINDEX RLS HARDENING OK' as result;
