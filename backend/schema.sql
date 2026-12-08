-- ================================================
-- NUTRI INDEX - Database Schema
-- Run this in Supabase SQL Editor
-- ================================================

-- 0. SHARED FUNCTION
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. USERS TABLE (required for auth guard + profiles)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  name TEXT,
  phone TEXT,
  role TEXT DEFAULT 'user',
  height TEXT DEFAULT '',
  weight NUMERIC DEFAULT 0,
  dob TEXT DEFAULT '',
  gender TEXT DEFAULT '',
  address TEXT DEFAULT '',
  activityLevel TEXT DEFAULT 'Moderate',
  dietType TEXT DEFAULT 'Non Vegetarian',
  conditions JSONB DEFAULT '[]',
  allergies JSONB DEFAULT '[]',
  membership TEXT DEFAULT 'Free',
  referral_code TEXT,
  referred_by_code TEXT,
  referral_discount NUMERIC DEFAULT 0,
  trial_end_date TIMESTAMPTZ,
  member_since DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read own profile" ON users FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON users FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Service role can manage all users" ON users FOR ALL USING (auth.role() = 'service_role');
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- 2. ORDERS TABLE
-- Stores Razorpay order records
CREATE TABLE IF NOT EXISTS orders (
  id BIGSERIAL PRIMARY KEY,
  razorpay_order_id TEXT UNIQUE NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT DEFAULT 'INR',
  plan_id TEXT NOT NULL,
  user_id TEXT,
  status TEXT DEFAULT 'created',
  discount INTEGER DEFAULT 0,
  payment_id TEXT,
  payment_method TEXT,
  failure_reason TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for quick lookups
CREATE INDEX IF NOT EXISTS idx_orders_razorpay_id ON orders(razorpay_order_id);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

-- 2. PAYMENTS TABLE
-- Stores successful payment records
CREATE TABLE IF NOT EXISTS payments (
  id BIGSERIAL PRIMARY KEY,
  razorpay_payment_id TEXT UNIQUE NOT NULL,
  razorpay_order_id TEXT,
  user_id TEXT,
  amount INTEGER NOT NULL,
  currency TEXT DEFAULT 'INR',
  status TEXT DEFAULT 'success',
  plan_id TEXT,
  method TEXT DEFAULT 'razorpay',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_razorpay_id ON payments(razorpay_payment_id);
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(user_id);

-- 3. SUBSCRIPTIONS TABLE
-- Tracks active and historical subscriptions
CREATE TABLE IF NOT EXISTS subscriptions (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  razorpay_subscription_id TEXT,
  razorpay_payment_id TEXT,
  razorpay_order_id TEXT,
  razorpay_plan_id TEXT,
  status TEXT DEFAULT 'active',
  start_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ NOT NULL,
  duration_months INTEGER DEFAULT 1,
  amount INTEGER DEFAULT 0,
  current_end TIMESTAMPTZ,
  auto_renew BOOLEAN DEFAULT TRUE,
  renewal_count INTEGER DEFAULT 0,
  activated_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  paused_at TIMESTAMPTZ,
  last_renewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_razorpay_sub_id ON subscriptions(razorpay_subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_end_date ON subscriptions(end_date);

-- 4. WEBHOOK LOGS TABLE
-- Stores all Razorpay webhook events for audit
CREATE TABLE IF NOT EXISTS webhook_logs (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,
  payload TEXT,
  processed BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_logs_event_type ON webhook_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_created_at ON webhook_logs(created_at);

-- 5. REFERRAL CODES TABLE
-- Maps each user_id to their shareable referral code (code -> user reverse lookup)
CREATE TABLE IF NOT EXISTS referral_codes (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT UNIQUE NOT NULL,
  code TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_codes_user ON referral_codes(user_id);
CREATE INDEX IF NOT EXISTS idx_referral_codes_code ON referral_codes(code);

-- 6. REFERRAL CREDITS TABLE
-- When a new user subscribes using a referrer's code, the referrer earns 10% off their next subscription.
-- UNIQUE (referred_user_id) guarantees one credit per referred user (their first subscription only).
CREATE TABLE IF NOT EXISTS referral_credits (
  id BIGSERIAL PRIMARY KEY,
  referrer_user_id TEXT NOT NULL,
  referred_user_id TEXT NOT NULL,
  pct INTEGER DEFAULT 10,
  status TEXT DEFAULT 'pending',
  order_id TEXT,
  referred_order_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  used_at TIMESTAMPTZ,
  UNIQUE (referred_user_id)
);

CREATE INDEX IF NOT EXISTS idx_referral_credits_referrer ON referral_credits(referrer_user_id);
CREATE INDEX IF NOT EXISTS idx_referral_credits_status ON referral_credits(status);

-- 7. Enable Row Level Security
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE referral_credits ENABLE ROW LEVEL SECURITY;

-- 6. Policies (restrict access)
-- Only service role can write webhook logs
CREATE POLICY "Service role can manage webhook_logs" ON webhook_logs
  FOR ALL USING (auth.role() = 'service_role');

-- Service role manages referral tables (app reads/writes them via the backend)
CREATE POLICY "Service role can manage referral_codes" ON referral_codes
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "Service role can manage referral_credits" ON referral_credits
  FOR ALL USING (auth.role() = 'service_role');

-- Users can read their own orders
CREATE POLICY "Users can read own orders" ON orders
  FOR SELECT USING (auth.uid()::text = user_id OR user_id IS NULL);

-- Service role can manage orders
CREATE POLICY "Service role can manage orders" ON orders
  FOR ALL USING (auth.role() = 'service_role');

-- Users can read their own payments
CREATE POLICY "Users can read own payments" ON payments
  FOR SELECT USING (auth.uid()::text = user_id);

-- Service role can manage payments
CREATE POLICY "Service role can manage payments" ON payments
  FOR ALL USING (auth.role() = 'service_role');

-- Users can read their own subscriptions
CREATE POLICY "Users can read own subscriptions" ON subscriptions
  FOR SELECT USING (auth.uid()::text = user_id);

-- Service role can manage subscriptions
CREATE POLICY "Service role can manage subscriptions" ON subscriptions
  FOR ALL USING (auth.role() = 'service_role');

-- 7. Function to auto-expire subscriptions
CREATE OR REPLACE FUNCTION expire_subscriptions()
RETURNS void AS $$
BEGIN
  UPDATE subscriptions
  SET status = 'expired', updated_at = NOW()
  WHERE status = 'active'
    AND end_date < NOW();
END;
$$ LANGUAGE plpgsql;

-- 8. Triggers to update updated_at timestamp
CREATE TRIGGER update_orders_updated_at
  BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_subscriptions_updated_at
  BEFORE UPDATE ON subscriptions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ================================================
-- 9. DAILY QUOTA SYSTEM (scans + AI analyses)
-- Mirrored in migrations/2026-10-28-quotas.sql — run that file in the
-- Supabase SQL editor for existing deployments (DEPLOYMENT BLOCKER:
-- without it the server falls back to a non-atomic JS counter).
-- ================================================

-- Per-user, per-day usage counters. Writes happen ONLY via the server's
-- service-role key through the RPCs below; RLS denies client writes so a
-- client can never inflate (or deflate) anyone's counters.
CREATE TABLE IF NOT EXISTS usage_counters (
  user_id UUID NOT NULL,
  usage_date DATE NOT NULL,
  scans INT NOT NULL DEFAULT 0,
  ai_analyses INT NOT NULL DEFAULT 0,
  ai_proxy_calls INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, usage_date)
);

-- Idempotent for deployments that created the table before ai_proxy_calls existed.
ALTER TABLE usage_counters ADD COLUMN IF NOT EXISTS ai_proxy_calls INT NOT NULL DEFAULT 0;

-- Trial window column (may pre-exist on newer deployments).
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_end_date TIMESTAMPTZ;

ALTER TABLE usage_counters ENABLE ROW LEVEL SECURITY;

-- Owners may READ their own counters (useful for client-side display)...
DROP POLICY IF EXISTS "Users can read own usage" ON usage_counters;
CREATE POLICY "Users can read own usage" ON usage_counters
  FOR SELECT USING (auth.uid() = user_id);

-- ...but there are NO insert/update/delete policies for clients: only the
-- service role (which bypasses RLS) can write counters, via the RPCs below.
DROP POLICY IF EXISTS "Service role can manage usage_counters" ON usage_counters;
CREATE POLICY "Service role can manage usage_counters" ON usage_counters
  FOR ALL USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- Atomically increment today's counter for a user. Concurrency-safe via
-- INSERT ... ON CONFLICT DO UPDATE (row-level lock on the target row).
-- p_kind: 'scan' | 'ai'. Day boundary is computed in p_timezone so quotas
-- reset at local midnight, not UTC.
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

-- Atomically increment today's AI-proxy call counter (separate, larger daily
-- budget for the /api/gemini proxy itself).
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

-- Read-only view of today's counters (zeros when no row exists yet).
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

-- Defense in depth: only the service role may execute these (RLS already
-- blocks client writes; this also blocks direct RPC invocation with the
-- anon key, which could otherwise be used to grief other users' counters).
REVOKE EXECUTE ON FUNCTION increment_daily_usage(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_daily_usage(UUID, TEXT, TEXT) TO service_role;
REVOKE EXECUTE ON FUNCTION increment_ai_proxy(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_ai_proxy(UUID, TEXT) TO service_role;
REVOKE EXECUTE ON FUNCTION get_daily_usage(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION get_daily_usage(UUID, TEXT) TO service_role;

-- ================================================
-- QUICK SETUP: Run this SQL in Supabase Dashboard
-- Go to: SQL Editor > New Query > Paste > Run
-- ================================================

-- ================================================
-- scan_history table (scan results persisted per user)
-- ================================================
CREATE TABLE IF NOT EXISTS scan_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  name TEXT,
  brand TEXT,
  type TEXT,
  score INTEGER,
  barcode TEXT,
  ingredients TEXT,
  nutrition JSONB DEFAULT '{}'::jsonb,
  aiAnalysis TEXT,
  healthTips JSONB DEFAULT '[]'::jsonb,
  warnings JSONB DEFAULT '[]'::jsonb,
  bannedIngredients JSONB DEFAULT '[]'::jsonb,
  healthRisks JSONB DEFAULT '[]'::jsonb,
  ingredientBreakdown JSONB DEFAULT '[]'::jsonb,
  sideEffects JSONB DEFAULT '[]'::jsonb,
  allergenInfo TEXT,
  personalizedNote TEXT,
  personalizedSuggestion TEXT,
  bannedReason TEXT,
  scanType TEXT,
  imageUrl TEXT,
  childFriendlyExplanation TEXT,
  alternatives JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE scan_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read own scans" ON scan_history FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own scans" ON scan_history FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete own scans" ON scan_history FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service role can manage all scans" ON scan_history FOR ALL USING (auth.role() = 'service_role');
CREATE TRIGGER update_scan_history_updated_at BEFORE UPDATE ON scan_history FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();