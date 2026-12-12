-- ShelfZero — Supabase Farmer Auth, Encrypted Profiles & Row-Level Security (RLS)
-- Paste and run this script in your Supabase Dashboard -> SQL Editor.

CREATE SEQUENCE IF NOT EXISTS public.farmer_code_seq START 1003;

-- 1. Farmer Profile linked 1:1 to Supabase auth.users (where Supabase stores bcrypt/argon2 passwords securely)
CREATE TABLE IF NOT EXISTS public.farmer_profiles (
    id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    farmer_id    TEXT UNIQUE NOT NULL DEFAULT ('FRM-' || nextval('public.farmer_code_seq')::TEXT),
    farmer_name  TEXT NOT NULL,
    email        TEXT UNIQUE NOT NULL,
    village      TEXT NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Farmer Harvest Batches scoped strictly to owner_uid = auth.uid()
CREATE TABLE IF NOT EXISTS public.farmer_batches (
    lot_id        TEXT PRIMARY KEY,
    owner_uid     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    farmer_id     TEXT NOT NULL,
    harvest_ts    TIMESTAMPTZ NOT NULL,
    payload_json  JSONB NOT NULL,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_farmer_batches_owner ON public.farmer_batches (owner_uid, harvest_ts DESC);

-- 3. Enable Row-Level Security so farmers can NEVER query another farmer's profile or harvest batches
ALTER TABLE public.farmer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_batches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Farmers view own profile" ON public.farmer_profiles;
CREATE POLICY "Farmers view own profile"
    ON public.farmer_profiles
    FOR SELECT
    USING (auth.uid() = id);

DROP POLICY IF EXISTS "Farmers insert own profile" ON public.farmer_profiles;
CREATE POLICY "Farmers insert own profile"
    ON public.farmer_profiles
    FOR INSERT
    WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Farmers update own profile" ON public.farmer_profiles;
CREATE POLICY "Farmers update own profile"
    ON public.farmer_profiles
    FOR UPDATE
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Farmers view own batches" ON public.farmer_batches;
CREATE POLICY "Farmers view own batches"
    ON public.farmer_batches
    FOR SELECT
    USING (auth.uid() = owner_uid);

DROP POLICY IF EXISTS "Farmers insert own batches" ON public.farmer_batches;
CREATE POLICY "Farmers insert own batches"
    ON public.farmer_batches
    FOR INSERT
    WITH CHECK (auth.uid() = owner_uid);

DROP POLICY IF EXISTS "Farmers update own batches" ON public.farmer_batches;
CREATE POLICY "Farmers update own batches"
    ON public.farmer_batches
    FOR UPDATE
    USING (auth.uid() = owner_uid)
    WITH CHECK (auth.uid() = owner_uid);

DROP POLICY IF EXISTS "Farmers delete own batches" ON public.farmer_batches;
CREATE POLICY "Farmers delete own batches"
    ON public.farmer_batches
    FOR DELETE
    USING (auth.uid() = owner_uid);
