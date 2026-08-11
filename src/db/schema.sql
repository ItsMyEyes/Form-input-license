CREATE TABLE IF NOT EXISTS licenses (
  id            SERIAL PRIMARY KEY,
  client_id     TEXT UNIQUE NOT NULL,
  license_key   TEXT NOT NULL,
  redirect_url  TEXT NOT NULL,
  label         TEXT,
  activated_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
