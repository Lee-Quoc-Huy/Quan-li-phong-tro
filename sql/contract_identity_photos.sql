BEGIN;

ALTER TABLE rental_private.contract_identity ADD COLUMN IF NOT EXISTS has_identity_photos boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS rental_private.contract_identity_photo (
  profile_id text NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  side text NOT NULL CHECK (side IN ('front', 'back')),
  image bytea CHECK (octet_length(image) BETWEEN 4 AND 1048576),
  PRIMARY KEY (profile_id, side)
);
ALTER TABLE rental_private.contract_identity_photo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rental_private.contract_identity_photo FROM PUBLIC, anon, authenticated;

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
