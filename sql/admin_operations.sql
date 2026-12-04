BEGIN;

-- Older installations can be upgraded without rerunning the initial admin seed.
ALTER TABLE public.dich_vu ADD COLUMN IF NOT EXISTS ma_chu_tro varchar(50);
ALTER TABLE public.hop_dong_thue ADD COLUMN IF NOT EXISTS ma_chu_tro varchar(50);
ALTER TABLE public.hoa_don ADD COLUMN IF NOT EXISTS ma_chu_tro varchar(50);
ALTER TABLE public.hoa_don ADD COLUMN IF NOT EXISTS ma_phong varchar(50);
ALTER TABLE public.hoa_don ADD COLUMN IF NOT EXISTS ma_nt varchar(50);
ALTER TABLE public.dang_ky ADD COLUMN IF NOT EXISTS ma_chu_tro varchar(50);
ALTER TABLE public.bao_tri ADD COLUMN IF NOT EXISTS ma_chu_tro varchar(50);
ALTER TABLE public.phan_hoi ADD COLUMN IF NOT EXISTS ma_chu_tro varchar(50);
ALTER TABLE public.phan_hoi ADD COLUMN IF NOT EXISTS chi_tiet jsonb;

CREATE TABLE IF NOT EXISTS public.cai_dat_he_thong (
  id varchar(50) PRIMARY KEY, landlord_id varchar(50),
  data jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.thong_bao (
  id varchar(80) PRIMARY KEY, sender_id varchar(50), sender_name text, receiver_id varchar(50),
  landlord_id varchar(50), type varchar(50), title text, message text, timestamp text,
  is_read boolean DEFAULT false, priority varchar(20) DEFAULT 'normal', action_url text, created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.giay_phep (
  id varchar(50) PRIMARY KEY, landlord_id varchar(50), data jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.nhat_ky_an_ninh (
  id varchar(50) PRIMARY KEY, landlord_id varchar(50), data jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz DEFAULT now()
);
ALTER TABLE public.cai_dat_he_thong ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thong_bao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.giay_phep ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nhat_ky_an_ninh ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cai_dat_he_thong ADD COLUMN IF NOT EXISTS admin_feature_flags jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.cai_dat_he_thong ADD COLUMN IF NOT EXISTS admin_alarm_reason text;

CREATE OR REPLACE FUNCTION rental_private.protect_admin_settings()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'DELETE' THEN
      IF OLD.id = 'main' OR OLD.admin_feature_flags <> '{}'::jsonb THEN
        RAISE EXCEPTION 'Cấu hình quản trị chỉ có thể thay đổi qua luồng quản trị.' USING ERRCODE = '42501';
      END IF;
    ELSIF TG_OP = 'INSERT' THEN
      IF NEW.admin_feature_flags <> '{}'::jsonb OR NEW.admin_alarm_reason IS NOT NULL THEN
        RAISE EXCEPTION 'Cấu hình quản trị chỉ có thể thay đổi qua luồng quản trị.' USING ERRCODE = '42501';
      END IF;
    ELSIF NEW.admin_feature_flags IS DISTINCT FROM OLD.admin_feature_flags
      OR NEW.admin_alarm_reason IS DISTINCT FROM OLD.admin_alarm_reason OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Cấu hình quản trị chỉ có thể thay đổi qua luồng quản trị.' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS protect_admin_settings ON public.cai_dat_he_thong;
CREATE TRIGGER protect_admin_settings BEFORE INSERT OR UPDATE OR DELETE ON public.cai_dat_he_thong
  FOR EACH ROW EXECUTE FUNCTION rental_private.protect_admin_settings();

CREATE OR REPLACE FUNCTION rental_private.require_admin()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor rental_private.accounts;
BEGIN
  actor := rental_private.active_account();
  IF actor.role <> 'admin' THEN
    RAISE EXCEPTION 'Chỉ quản trị viên đã xác thực mới có quyền thực hiện.' USING ERRCODE = '42501';
  END IF;
  RETURN actor.profile_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.rental_admin_remove(target_id text, confirm_all boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor_id text := rental_private.require_admin();
  protected_ids text[];
  protected_auth uuid[];
  removed_auth uuid[];
  room_ids text[];
  cluster_ids text[];
  contract_ids text[];
BEGIN
  IF confirm_all IS NULL OR (confirm_all AND target_id IS NOT NULL)
    OR (NOT confirm_all AND nullif(btrim(target_id), '') IS NULL) THEN
    RAISE EXCEPTION 'Chọn tài khoản hoặc xác nhận phạm vi xóa toàn bộ.';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(725931004);
  protected_ids := ARRAY(
    SELECT id FROM public.profiles WHERE role = 'admin'
    UNION SELECT ma_qtv FROM public.quan_tri_vien
    UNION SELECT profile_id FROM rental_private.accounts WHERE role = 'admin'
    UNION SELECT actor_id
    UNION SELECT 'admin_root'
  );
  protected_auth := ARRAY(
    SELECT u.id FROM auth.users u
    WHERE u.id::text = ANY(protected_ids)
      OR EXISTS (SELECT 1 FROM rental_private.accounts a WHERE a.auth_id = u.id AND a.profile_id = ANY(protected_ids))
      OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ANY(protected_ids) AND lower(p.email) = lower(u.email))
      OR EXISTS (SELECT 1 FROM public.quan_tri_vien q WHERE lower(q.email) = lower(u.email))
  );

  IF confirm_all THEN
    removed_auth := ARRAY(
      SELECT u.id FROM auth.users u WHERE NOT (u.id = ANY(protected_auth))
        AND (u.raw_user_meta_data->>'intent' IN ('tenant', 'landlord')
          OR EXISTS (SELECT 1 FROM rental_private.accounts a WHERE a.auth_id = u.id AND a.role IN ('tenant', 'landlord'))
          OR EXISTS (SELECT 1 FROM rental_private.applications a WHERE a.auth_id = u.id))
    );
    DELETE FROM rental_private.viewings;
    DELETE FROM rental_private.alerts;
    DELETE FROM rental_private.applications WHERE NOT (auth_id = ANY(protected_auth));
    DELETE FROM rental_private.accounts WHERE NOT (profile_id = ANY(protected_ids));
    DELETE FROM public.thanh_toan;
    DELETE FROM public.phieu_thu;
    DELETE FROM public.phieu_chi;
    DELETE FROM public.hoa_don;
    DELETE FROM public.hop_dong_thue;
    DELETE FROM public.dang_ky;
    DELETE FROM public.bao_tri;
    DELETE FROM public.phan_hoi;
    DELETE FROM public.chi_so;
    DELETE FROM public.thiet_bi;
    DELETE FROM public.thong_bao;
    DELETE FROM public.giay_phep;
    DELETE FROM public.nhat_ky_an_ninh;
    DELETE FROM public.cai_dat_he_thong;
    DELETE FROM public.dich_vu;
    DELETE FROM public.nguoi_thue WHERE NOT (ma_nt = ANY(protected_ids));
    DELETE FROM public.phong;
    DELETE FROM public.khu_tro;
    DELETE FROM public.chu_tro WHERE NOT (ma_chu_tro = ANY(protected_ids));
    DELETE FROM public.profiles WHERE NOT (id = ANY(protected_ids));
  ELSE
    IF target_id = ANY(protected_ids) THEN
      RAISE EXCEPTION 'Không thể xóa tài khoản quản trị viên.';
    END IF;
    removed_auth := ARRAY(
      SELECT u.id FROM auth.users u
      WHERE NOT (u.id = ANY(protected_auth))
        AND (EXISTS (SELECT 1 FROM rental_private.accounts a WHERE a.auth_id = u.id AND a.profile_id = target_id)
          OR (u.id::text = target_id AND (u.raw_user_meta_data->>'intent' IN ('tenant', 'landlord')
            OR EXISTS (SELECT 1 FROM rental_private.applications a WHERE a.auth_id = u.id))))
    );
    IF EXISTS (SELECT 1 FROM rental_private.accounts a WHERE a.profile_id = target_id AND a.auth_id = ANY(protected_auth)) THEN
      RAISE EXCEPTION 'Tài khoản này có liên kết với quản trị viên.';
    END IF;
    cluster_ids := ARRAY(SELECT ma_khu FROM public.khu_tro WHERE ma_chu_tro = target_id);
    room_ids := ARRAY(SELECT ma_phong FROM public.phong WHERE ma_chu_tro = target_id OR ma_khu = ANY(cluster_ids));
    contract_ids := ARRAY(SELECT ma_hd FROM public.hop_dong_thue
      WHERE ma_chu_tro = target_id OR ma_nguoi_thue = target_id OR ma_phong = ANY(room_ids));
    DELETE FROM public.thanh_toan WHERE ma_hdon IN (
      SELECT ma_hdon FROM public.hoa_don WHERE ma_chu_tro = target_id OR ma_nt = target_id
        OR ma_phong = ANY(room_ids) OR ma_hd = ANY(contract_ids));
    DELETE FROM public.phieu_thu WHERE ma_nt = target_id OR ma_hd = ANY(contract_ids);
    DELETE FROM public.phieu_chi WHERE ma_khu = ANY(cluster_ids);
    DELETE FROM public.hoa_don WHERE ma_chu_tro = target_id OR ma_nt = target_id
      OR ma_phong = ANY(room_ids) OR ma_hd = ANY(contract_ids);
    DELETE FROM public.hop_dong_thue WHERE ma_hd = ANY(contract_ids);
    DELETE FROM public.dang_ky WHERE ma_chu_tro = target_id OR ma_nt = target_id OR ma_phong = ANY(room_ids);
    DELETE FROM public.bao_tri WHERE ma_chu_tro = target_id OR ma_nt = target_id OR ma_phong = ANY(room_ids);
    DELETE FROM public.phan_hoi WHERE ma_chu_tro = target_id OR ma_nt = target_id;
    DELETE FROM public.thong_bao WHERE landlord_id = target_id OR sender_id = target_id OR receiver_id = target_id;
    DELETE FROM public.chi_so WHERE ma_phong = ANY(room_ids);
    DELETE FROM public.thiet_bi WHERE ma_phong = ANY(room_ids);
    DELETE FROM public.dich_vu WHERE ma_chu_tro = target_id;
    DELETE FROM public.cai_dat_he_thong WHERE id = target_id OR landlord_id = target_id;
    DELETE FROM public.giay_phep WHERE landlord_id = target_id;
    DELETE FROM public.nhat_ky_an_ninh WHERE landlord_id = target_id;
    DELETE FROM rental_private.viewings WHERE landlord_id = target_id OR tenant_id = target_id OR room_id = ANY(room_ids);
    DELETE FROM rental_private.alerts WHERE recipient = target_id;
    DELETE FROM rental_private.applications WHERE auth_id = ANY(removed_auth);
    DELETE FROM rental_private.accounts WHERE profile_id = target_id;
    UPDATE public.profiles SET landlord_id = NULL, room_id = NULL
      WHERE landlord_id = target_id OR room_id = ANY(room_ids);
    UPDATE public.nguoi_thue SET ma_chu_tro = NULL, ma_phong = NULL
      WHERE ma_chu_tro = target_id OR ma_phong = ANY(room_ids);
    UPDATE public.phong SET trang_thai = 'available',
      chi_tiet = chi_tiet - ARRAY['currentTenantId', 'currentTenantName', 'currentTenantPhone']
      WHERE chi_tiet->>'currentTenantId' = target_id;
    DELETE FROM public.nguoi_thue WHERE ma_nt = target_id;
    DELETE FROM public.phong WHERE ma_phong = ANY(room_ids);
    DELETE FROM public.khu_tro WHERE ma_khu = ANY(cluster_ids);
    DELETE FROM public.chu_tro WHERE ma_chu_tro = target_id;
    DELETE FROM public.profiles WHERE id = target_id;
  END IF;
  DELETE FROM auth.users WHERE id = ANY(removed_auth);
END;
$$;

CREATE OR REPLACE FUNCTION public.rental_admin_account_status(target_id text, new_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM rental_private.require_admin();
  PERFORM pg_catalog.pg_advisory_xact_lock(725931004);
  IF new_status IS NULL OR new_status NOT IN ('active', 'locked') THEN
    RAISE EXCEPTION 'Trạng thái tài khoản không hợp lệ.';
  END IF;
  UPDATE public.profiles SET status = new_status
    WHERE id = target_id AND target_id <> 'admin_root' AND role IN ('tenant', 'landlord') AND status IN ('active', 'locked')
      AND NOT EXISTS (SELECT 1 FROM rental_private.accounts WHERE profile_id = target_id AND role = 'admin')
      AND NOT EXISTS (SELECT 1 FROM public.quan_tri_vien WHERE ma_qtv = target_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy tài khoản có thể khóa hoặc mở khóa.'; END IF;
  UPDATE public.chu_tro SET trang_thai = new_status WHERE ma_chu_tro = target_id;
  UPDATE public.nguoi_thue SET trang_thai = new_status WHERE ma_nt = target_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.rental_admin_resolve_complaint(complaint_id text, response text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM rental_private.require_admin();
  IF nullif(btrim(response), '') IS NULL THEN RAISE EXCEPTION 'Nhập nội dung phản hồi.'; END IF;
  UPDATE public.phan_hoi SET trang_thai = 'resolved',
    chi_tiet = coalesce(chi_tiet, '{}'::jsonb) || jsonb_build_object('status', 'resolved', 'adminResponse', btrim(response))
    WHERE ma_ph = complaint_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy khiếu nại.'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.rental_admin_features(target_id text, flags jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  scoped_id text := coalesce(target_id, 'main');
  result jsonb;
BEGIN
  PERFORM rental_private.require_admin();
  IF scoped_id <> 'main' AND NOT EXISTS (SELECT 1 FROM public.chu_tro WHERE ma_chu_tro = scoped_id) THEN
    RAISE EXCEPTION 'Không tìm thấy chủ trọ.';
  END IF;
  IF flags IS NULL OR jsonb_typeof(flags) <> 'object' THEN RAISE EXCEPTION 'Cấu hình không hợp lệ.'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each(flags) f WHERE jsonb_typeof(f.value) <> 'boolean' OR f.key NOT IN (
    'enableIoTMeters', 'enableAutoBilling', 'enableVietQR', 'enableDigitalContracts',
    'enableIssueTickets', 'enableGoogleSheetSync', 'enableComplaints', 'enableEmergencyAlarm'
  )) THEN RAISE EXCEPTION 'Tính năng không hợp lệ.'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(725931004);
  IF flags <> '{}'::jsonb THEN
    INSERT INTO public.cai_dat_he_thong AS cfg (id, landlord_id, admin_feature_flags)
      VALUES(scoped_id, scoped_id, flags)
      ON CONFLICT (id) DO UPDATE SET
        admin_feature_flags = cfg.admin_feature_flags || flags,
        updated_at = now();
  END IF;
  SELECT coalesce((SELECT data->'featureFlags' FROM public.cai_dat_he_thong WHERE id = scoped_id AND scoped_id <> 'main'), '{}'::jsonb)
    || coalesce((SELECT data->'landlordFeatureFlags'->scoped_id FROM public.cai_dat_he_thong WHERE id = 'main'), '{}'::jsonb)
    || coalesce((SELECT admin_feature_flags FROM public.cai_dat_he_thong WHERE id = 'main'), '{}'::jsonb)
    || coalesce((SELECT admin_feature_flags FROM public.cai_dat_he_thong WHERE id = scoped_id), '{}'::jsonb) INTO result;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.rental_admin_alarm(reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor_id text := rental_private.require_admin();
  message text := nullif(left(btrim(reason), 500), '');
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(725931004);
  INSERT INTO public.cai_dat_he_thong(id, landlord_id, admin_alarm_reason)
    VALUES('main', 'main', message)
    ON CONFLICT (id) DO UPDATE SET admin_alarm_reason = excluded.admin_alarm_reason, updated_at = now();
  IF message IS NOT NULL THEN
    INSERT INTO rental_private.alerts(recipient, kind, text_body)
      SELECT profile_id, 'emergency', message FROM rental_private.accounts WHERE role IN ('tenant', 'landlord');
    INSERT INTO public.nhat_ky_an_ninh(id, landlord_id, data)
      VALUES(gen_random_uuid()::text, 'main', jsonb_build_object('performedBy', actor_id, 'note', message,
        'action', 'emergency_alarm', 'targetType', 'main_gate', 'targetLabel', 'Toàn hệ thống', 'role', 'admin', 'success', true));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.rental_admin_profile(changes jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor_id text := rental_private.require_admin();
BEGIN
  UPDATE public.profiles SET
    name = coalesce(changes->>'name', name),
    phone = coalesce(changes->>'phone', phone),
    id_card = coalesce(changes->>'idCard', id_card),
    age = coalesce((changes->>'age')::integer, age),
    avatar = coalesce(changes->>'avatar', avatar),
    updated_at = now()
  WHERE id = actor_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy hồ sơ quản trị.'; END IF;
  UPDATE public.quan_tri_vien SET
    ho_ten = coalesce(changes->>'name', ho_ten),
    sdt = coalesce(changes->>'phone', sdt),
    cccd = coalesce(changes->>'idCard', cccd),
    avatar = coalesce(changes->>'avatar', avatar)
  WHERE ma_qtv = actor_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.rental_alert_snapshot(mark_read boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('alerts', public.rental_alerts(mark_read), 'alarmReason',
    (SELECT admin_alarm_reason FROM public.cai_dat_he_thong WHERE id = 'main'));
$$;

REVOKE ALL ON FUNCTION public.rental_admin_remove(text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rental_admin_account_status(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rental_admin_resolve_complaint(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rental_admin_remove(text, boolean),
  public.rental_admin_account_status(text, text), public.rental_admin_resolve_complaint(text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.rental_admin_features(text, jsonb), public.rental_admin_alarm(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rental_admin_features(text, jsonb), public.rental_admin_alarm(text) TO authenticated;
REVOKE ALL ON FUNCTION public.rental_admin_profile(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rental_admin_profile(jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.rental_alert_snapshot(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rental_alert_snapshot(boolean) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
