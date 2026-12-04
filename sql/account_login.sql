BEGIN;

CREATE TABLE IF NOT EXISTS rental_private.web_credentials (
  profile_id text PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  email text UNIQUE NOT NULL CHECK (email = lower(btrim(email))),
  salt text NOT NULL CHECK (salt ~ '^[0-9a-f]{32}$'),
  password_hash text NOT NULL CHECK (password_hash ~ '^[0-9a-f]{128}$')
);
CREATE TABLE IF NOT EXISTS rental_private.web_sessions (
  token_hash text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES rental_private.web_credentials(profile_id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS web_sessions_profile_idx ON rental_private.web_sessions(profile_id);
CREATE INDEX IF NOT EXISTS web_sessions_expiry_idx ON rental_private.web_sessions(expires_at);
CREATE INDEX IF NOT EXISTS profiles_login_email_idx ON public.profiles (lower(email));
CREATE TABLE IF NOT EXISTS rental_private.login_attempts (
  email_hash text PRIMARY KEY, attempts integer NOT NULL, window_start timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS login_attempts_window_idx ON rental_private.login_attempts(window_start);
REVOKE ALL ON rental_private.web_credentials, rental_private.web_sessions, rental_private.login_attempts
  FROM PUBLIC, anon, authenticated;

-- Applications can now originate from a local registration or a legacy Auth user.
ALTER TABLE rental_private.applications DROP CONSTRAINT IF EXISTS applications_auth_id_fkey;
DROP TRIGGER IF EXISTS notify_sql_admins ON rental_private.applications;
UPDATE public.profiles SET status = 'active' WHERE role = 'tenant' AND status = 'pending_approval';

DO $$
BEGIN
  IF to_regclass('rental_private.admin_credentials') IS NOT NULL THEN
    INSERT INTO rental_private.web_credentials(profile_id, email, salt, password_hash)
    SELECT p.id, lower(btrim(p.email)), c.salt, c.password_hash
    FROM rental_private.admin_credentials c JOIN public.profiles p ON p.id = c.profile_id
    WHERE p.role = 'admin' AND p.status = 'active' AND p.email LIKE '%@%'
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION rental_private.active_account()
RETURNS rental_private.accounts LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result rental_private.accounts;
BEGIN
  IF session_user = 'postgres' AND current_setting('role', true) = 'none' THEN
    SELECT NULL::uuid, p.id, p.role INTO result
    FROM rental_private.web_sessions s
    JOIN public.profiles p ON p.id = s.profile_id AND p.status = 'active'
    WHERE s.token_hash = current_setting('wldt.web_session', true) AND s.expires_at > now();
    IF FOUND THEN RETURN result; END IF;
  END IF;
  RAISE EXCEPTION 'Hãy đăng nhập lại để tiếp tục.' USING ERRCODE = '42501';
END;
$$;

CREATE OR REPLACE FUNCTION rental_private.protect_login_identity()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Hồ sơ chỉ được xóa qua máy chủ.' USING ERRCODE = '42501';
    ELSIF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'Tài khoản chỉ được tạo qua máy chủ.' USING ERRCODE = '42501';
    ELSIF NEW.id IS DISTINCT FROM OLD.id OR NEW.role IS DISTINCT FROM OLD.role
      OR NEW.status IS DISTINCT FROM OLD.status OR NEW.email IS DISTINCT FROM OLD.email
      OR NEW.password_hash IS DISTINCT FROM OLD.password_hash
      OR OLD.role = 'admin' OR OLD.id = 'admin_root' THEN
      RAISE EXCEPTION 'Thông tin đăng nhập chỉ được cập nhật qua máy chủ.' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS protect_login_identity ON public.profiles;
CREATE TRIGGER protect_login_identity BEFORE INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION rental_private.protect_login_identity();

CREATE OR REPLACE FUNCTION rental_private.remove_local_application()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM rental_private.applications WHERE auth_id::text = OLD.id;
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS remove_local_application ON public.profiles;
CREATE TRIGGER remove_local_application AFTER DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION rental_private.remove_local_application();

CREATE OR REPLACE FUNCTION rental_private.revoke_inactive_web_sessions()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM rental_private.web_sessions WHERE profile_id = NEW.id;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS revoke_inactive_web_sessions ON public.profiles;
CREATE TRIGGER revoke_inactive_web_sessions AFTER UPDATE OF status ON public.profiles
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IS DISTINCT FROM 'active')
  EXECUTE FUNCTION rental_private.revoke_inactive_web_sessions();

CREATE OR REPLACE FUNCTION public.rental_landlord_requests(decide_id uuid DEFAULT NULL, approve boolean DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE item rental_private.applications%ROWTYPE; owner_id text; host text;
BEGIN
  PERFORM rental_private.require_admin();
  IF decide_id IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(725931004);
    SELECT * INTO item FROM rental_private.applications WHERE auth_id = decide_id AND status = 'pending' FOR UPDATE;
    IF NOT FOUND OR approve IS NULL THEN RAISE EXCEPTION 'Hồ sơ đã được xử lý hoặc không còn tồn tại.'; END IF;
    owner_id := item.auth_id::text;
    IF approve THEN
      host := 'TRX' || upper(substr(replace(owner_id, '-', ''), 1, 10));
      INSERT INTO public.profiles AS p(id, name, email, phone, role, status, host_code, house_name, house_address)
      VALUES(owner_id, item.name, item.email, item.phone, 'landlord', 'active', host, item.house_name, item.address)
      ON CONFLICT (id) DO UPDATE SET status = 'active', host_code = excluded.host_code
        WHERE p.status = 'pending_approval' AND p.role = 'landlord' AND lower(p.email) = lower(excluded.email);
      IF NOT FOUND THEN RAISE EXCEPTION 'Hồ sơ bị trùng với tài khoản đang tồn tại.'; END IF;
      INSERT INTO public.chu_tro(ma_chu_tro, ho_ten, sdt, email, dia_chi, host_code, trang_thai)
      VALUES(owner_id, item.name, item.phone, item.email, item.address, host, 'active');
      INSERT INTO public.khu_tro(ma_khu, ma_chu_tro, ten_khu, dia_chi)
      VALUES('khu_' || owner_id, owner_id, item.house_name, item.address);
    ELSE
      UPDATE public.profiles SET status = 'rejected' WHERE id = owner_id AND status = 'pending_approval';
    END IF;
    UPDATE rental_private.applications SET status = CASE WHEN approve THEN 'approved' ELSE 'rejected' END WHERE auth_id = decide_id;
  END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(items)) FROM (
    SELECT * FROM rental_private.applications ORDER BY (status = 'pending') DESC, created_at DESC LIMIT 100
  ) items), '[]'::jsonb);
END;
$$;

-- The application server is the sole caller of the legacy account provisioning path's replacements.
REVOKE EXECUTE ON FUNCTION public.rental_account() FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
