BEGIN;

CREATE SCHEMA IF NOT EXISTS rental_private;
ALTER TABLE rental_private.contract_identity ADD COLUMN IF NOT EXISTS id_card_exported boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS rental_private.google_sheet_connections (
  landlord_id text PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  webhook_url text NOT NULL,
  connection_key text NOT NULL,
  spreadsheet_url text NOT NULL,
  cluster_id text,
  auto_sync boolean NOT NULL DEFAULT true,
  revision bigint NOT NULL DEFAULT 1,
  synced_revision bigint NOT NULL DEFAULT 0,
  due_at timestamptz NOT NULL DEFAULT now(),
  lease_id uuid,
  lease_until timestamptz,
  last_success_at timestamptz,
  last_error text
);
ALTER TABLE rental_private.google_sheet_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rental_private.google_sheet_connections FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS google_sheet_pending_idx
  ON rental_private.google_sheet_connections(due_at)
  WHERE auto_sync AND revision <> synced_revision;

CREATE OR REPLACE FUNCTION rental_private.queue_google_sheet_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  before_row jsonb;
  after_row jsonb;
  item jsonb;
  owner_ids text[] := ARRAY[]::text[];
  owner_id text;
BEGIN
  IF TG_OP <> 'INSERT' THEN before_row := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN after_row := to_jsonb(NEW); END IF;

  IF TG_TABLE_NAME = 'profiles' THEN
    IF before_row->>'role' IS DISTINCT FROM 'tenant' THEN before_row := NULL; END IF;
    IF after_row->>'role' IS DISTINCT FROM 'tenant' THEN after_row := NULL; END IF;
    IF (before_row - ARRAY['updated_at','avatar','email','age','hometown','password_hash'])
       IS NOT DISTINCT FROM (after_row - ARRAY['updated_at','avatar','email','age','hometown','password_hash']) THEN RETURN NULL; END IF;
  ELSIF TG_TABLE_SCHEMA = 'rental_private' AND TG_TABLE_NAME = 'contract_identity' THEN
    IF before_row->'data'->>'birth' IS NOT DISTINCT FROM after_row->'data'->>'birth' THEN RETURN NULL; END IF;
    SELECT p.landlord_id INTO owner_id FROM public.profiles p
    WHERE p.id = coalesce(after_row->>'profile_id',before_row->>'profile_id') AND p.role = 'tenant';
    IF owner_id IS NOT NULL THEN owner_ids := array_append(owner_ids, owner_id); END IF;
  ELSIF TG_TABLE_NAME = 'phong' THEN
    IF (before_row - ARRAY['chi_tiet','chi_so_dien_dau','chi_so_nuoc_dau','mo_ta','loai_phong'])
       IS NOT DISTINCT FROM (after_row - ARRAY['chi_tiet','chi_so_dien_dau','chi_so_nuoc_dau','mo_ta','loai_phong'])
       AND before_row->'chi_tiet'->>'currentTenantId' IS NOT DISTINCT FROM after_row->'chi_tiet'->>'currentTenantId' THEN RETURN NULL; END IF;
  ELSIF before_row IS NOT DISTINCT FROM after_row THEN
    RETURN NULL;
  END IF;

  FOREACH item IN ARRAY ARRAY[before_row, after_row] LOOP
    owner_id := CASE WHEN TG_TABLE_NAME = 'profiles' THEN item->>'landlord_id' ELSE item->>'ma_chu_tro' END;
    IF owner_id IS NULL AND TG_TABLE_NAME = 'hoa_don' THEN
      SELECT coalesce(
        (SELECT h.ma_chu_tro FROM public.hop_dong_thue h WHERE h.ma_hd = item->>'ma_hd'),
        (SELECT r.ma_chu_tro FROM public.phong r WHERE r.ma_phong = coalesce(item->>'ma_phong',item->'chi_tiet'->>'roomId'))
      ) INTO owner_id;
    END IF;
    IF owner_id IS NOT NULL THEN owner_ids := array_append(owner_ids, owner_id); END IF;
  END LOOP;

  UPDATE rental_private.google_sheet_connections
  SET revision = revision + 1,
      due_at = CASE WHEN revision = synced_revision THEN now() + interval '30 seconds' ELSE due_at END
  WHERE landlord_id = ANY(owner_ids);
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION rental_private.queue_google_sheet_change() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE source_table text;
BEGIN
  FOREACH source_table IN ARRAY ARRAY['khu_tro','phong','profiles','hop_dong_thue','hoa_don'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS queue_google_sheet_change ON public.%I', source_table);
    EXECUTE format('CREATE TRIGGER queue_google_sheet_change AFTER INSERT OR UPDATE OR DELETE ON public.%I
      FOR EACH ROW EXECUTE FUNCTION rental_private.queue_google_sheet_change()', source_table);
  END LOOP;
END;
$$;

DROP TRIGGER IF EXISTS queue_google_sheet_change ON rental_private.contract_identity;
CREATE TRIGGER queue_google_sheet_change AFTER INSERT OR UPDATE OR DELETE ON rental_private.contract_identity
FOR EACH ROW EXECUTE FUNCTION rental_private.queue_google_sheet_change();

COMMIT;
