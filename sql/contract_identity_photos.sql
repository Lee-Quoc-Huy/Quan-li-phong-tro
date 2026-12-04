BEGIN;

ALTER TABLE rental_private.contract_identity ADD COLUMN IF NOT EXISTS has_identity_photos boolean NOT NULL DEFAULT false;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('contract-identity', 'contract-identity', false, 1048576, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

DROP POLICY IF EXISTS contract_identity_server_only ON storage.objects;
CREATE POLICY contract_identity_server_only ON storage.objects
AS RESTRICTIVE FOR ALL TO anon, authenticated
USING (bucket_id <> 'contract-identity')
WITH CHECK (bucket_id <> 'contract-identity');

COMMIT;
