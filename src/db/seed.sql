INSERT INTO licenses (client_id, license_key, redirect_url, label)
VALUES
  ('demo-client', 'DEMO-KEY-12345', 'https://example.com/dashboard/demo', 'Demo Client')
ON CONFLICT (client_id) DO NOTHING;
