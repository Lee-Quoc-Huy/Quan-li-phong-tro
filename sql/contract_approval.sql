BEGIN;

-- This table is served through the authenticated Node API.
REVOKE ALL ON public.hop_dong_thue FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Anon public access hop_dong_thue" ON public.hop_dong_thue;
UPDATE public.hop_dong_thue AS contract SET ma_chu_tro = room.ma_chu_tro
FROM public.phong AS room
WHERE contract.ma_chu_tro IS NULL AND contract.ma_phong = room.ma_phong AND room.ma_chu_tro IS NOT NULL;
CREATE INDEX IF NOT EXISTS hop_dong_thue_landlord_idx ON public.hop_dong_thue(ma_chu_tro);
CREATE INDEX IF NOT EXISTS hop_dong_thue_tenant_idx ON public.hop_dong_thue(ma_nguoi_thue);

CREATE TABLE IF NOT EXISTS rental_private.contract_identity (
  profile_id text PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  data jsonb NOT NULL DEFAULT '{}'::jsonb
);
REVOKE ALL ON rental_private.contract_identity FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS rental_private.contract_identity_share (
  request_id text PRIMARY KEY REFERENCES public.dang_ky(ma_dk) ON DELETE CASCADE,
  tenant_id text NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  landlord_id text NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE
);
REVOKE ALL ON rental_private.contract_identity_share FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
