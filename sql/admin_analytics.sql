BEGIN;

-- Run after rental_viewings.sql, admin_operations.sql and account_login.sql.

CREATE TABLE IF NOT EXISTS rental_private.admin_activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id text NOT NULL,
  action text NOT NULL,
  target text,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON rental_private.admin_activity FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS admin_analytics_profiles_created_idx ON public.profiles(created_at);
CREATE INDEX IF NOT EXISTS admin_analytics_viewings_accepted_idx ON rental_private.viewings(starts_at) WHERE status = 'accepted';
CREATE INDEX IF NOT EXISTS admin_analytics_contract_link_idx
  ON public.hop_dong_thue(ma_nguoi_thue, ma_chu_tro, ma_phong, ngay_bat_dau)
  WHERE trang_thai IN ('pending', 'active');
CREATE INDEX IF NOT EXISTS admin_analytics_invoice_date_idx ON public.hoa_don(ngay_lap);
CREATE INDEX IF NOT EXISTS admin_analytics_room_cluster_idx ON public.phong(ma_khu);

COMMIT;
