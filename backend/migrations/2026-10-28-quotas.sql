-- ============================================================================
-- NutriIndex quota migration — 2026-10-28
--
-- DEPLOYMENT BLOCKER: this file MUST be run in the Supabase SQL editor
-- (Dashboard > SQL Editor > New Query > paste > Run) before deploying the
-- server build that ships /api/quota. Without it, /api/quota/consume falls
-- back to a NON-ATOMIC JS read-modify-write on usage_counters and the
-- server logs a loud "[quotas] RPC missing" warning.
--
-- All statements are idempotent (safe to re-run).
-- ============================================================================

-- 1. Per-user, per-day usage counters. Only the server's service-role key
--    writes these (via the RPCs below); clients can at most SELECT their own row.
CREATE TABLE IF NOT EXISTS usage_counters (
  user_id UUID NOT NULL,
  usage_date DATE NOT NULL,
  scans INT NOT NULL DEFAULT 0,
  ai_analyses INT NOT NULL DEFAULT 0,
  ai_proxy_calls INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, usage_date)
);

ALTER TABLE usage_counters ADD COLUMN IF NOT EXISTS ai_proxy_calls INT NOT NULL DEFAULT 0;

-- 2. Server-enforced trial window on the users table.
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_end_date TIMESTAMPTZ;

-- 3. RLS: owners may read their own counters; NO client insert/update/delete
--    policies exist, so clients cannot tamper with counters. Service role
--    (which the server uses) bypasses RLS.
ALTER TABLE usage_counters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own usage" ON usage_counters;
CREATE POLICY "Users can read own usage" ON usage_counters
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role can manage usage_counters" ON usage_counters;
CREATE POLICY "Service role can manage usage_counters" ON usage_counters
  FOR ALL USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- 4. Atomic daily increment for scans / AI analyses. Concurrency-safe:
--    INSERT ... ON CONFLICT (user_id, usage_date) DO UPDATE takes a row lock
--    on the target row, so concurrent calls can never lose an increment.
--    The day boundary is computed in p_timezone (default Asia/Kolkata) so
--    quotas reset at local midnight.
CREATE OR REPLACE FUNCTION increment_daily_usage(
  p_user_id UUID,
  p_kind TEXT,
  p_timezone TEXT DEFAULT 'Asia/Kolkata'
) RETURNS JSONB AS $$
DECLARE
  v_date DATE := (NOW() AT TIME ZONE p_timezone)::date;
  v_scans INT;
  v_ai INT;
BEGIN
  IF p_kind NOT IN ('scan', 'ai') THEN
    RAISE EXCEPTION 'invalid usage kind: %', p_kind;
  END IF;
  INSERT INTO usage_counters (user_id, usage_date, scans, ai_analyses)
  VALUES (
    p_user_id,
    v_date,
    CASE WHEN p_kind = 'scan' THEN 1 ELSE 0 END,
    CASE WHEN p_kind = 'ai' THEN 1 ELSE 0 END
  )
  ON CONFLICT (user_id, usage_date) DO UPDATE
    SET scans = usage_counters.scans + excluded.scans,
        ai_analyses = usage_counters.ai_analyses + excluded.ai_analyses
  RETURNING scans, ai_analyses INTO v_scans, v_ai;
  RETURN JSONB_BUILD_OBJECT('usage_date', v_date, 'scans', v_scans, 'ai_analyses', v_ai);
END;
$$ LANGUAGE plpgsql;

-- 5. Atomic daily increment for AI-proxy calls (larger per-day budget for the
--    /api/gemini proxy itself, separate from the 3/day user-facing AI quota).
CREATE OR REPLACE FUNCTION increment_ai_proxy(
  p_user_id UUID,
  p_timezone TEXT DEFAULT 'Asia/Kolkata'
) RETURNS JSONB AS $$
DECLARE
  v_date DATE := (NOW() AT TIME ZONE p_timezone)::date;
  v_calls INT;
BEGIN
  INSERT INTO usage_counters (user_id, usage_date, ai_proxy_calls)
  VALUES (p_user_id, v_date, 1)
  ON CONFLICT (user_id, usage_date) DO UPDATE
    SET ai_proxy_calls = usage_counters.ai_proxy_calls + 1
  RETURNING ai_proxy_calls INTO v_calls;
  RETURN JSONB_BUILD_OBJECT('usage_date', v_date, 'ai_proxy_calls', v_calls);
END;
$$ LANGUAGE plpgsql;

-- 6. Read-only view of today's counters (zeros when no row exists yet).
CREATE OR REPLACE FUNCTION get_daily_usage(
  p_user_id UUID,
  p_timezone TEXT DEFAULT 'Asia/Kolkata'
) RETURNS JSONB AS $$
DECLARE
  v_date DATE := (NOW() AT TIME ZONE p_timezone)::date;
  v_row usage_counters%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM usage_counters
  WHERE user_id = p_user_id AND usage_date = v_date;
  RETURN JSONB_BUILD_OBJECT(
    'usage_date', v_date,
    'scans', COALESCE(v_row.scans, 0),
    'ai_analyses', COALESCE(v_row.ai_analyses, 0),
    'ai_proxy_calls', COALESCE(v_row.ai_proxy_calls, 0)
  );
END;
$$ LANGUAGE plpgsql;

-- 7. Defense in depth: only the service role may execute these functions.
--    RLS already blocks client writes; this also blocks direct RPC calls
--    with the anon key (which could otherwise grief other users' counters).
REVOKE EXECUTE ON FUNCTION increment_daily_usage(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_daily_usage(UUID, TEXT, TEXT) TO service_role;
REVOKE EXECUTE ON FUNCTION increment_ai_proxy(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_ai_proxy(UUID, TEXT) TO service_role;
REVOKE EXECUTE ON FUNCTION get_daily_usage(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION get_daily_usage(UUID, TEXT) TO service_role;
