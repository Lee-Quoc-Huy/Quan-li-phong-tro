BEGIN;
CREATE SCHEMA IF NOT EXISTS rental_private;
REVOKE ALL ON SCHEMA rental_private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS rental_private.accounts (
  auth_id uuid PRIMARY KEY REFERENCES auth.users(id),
  profile_id text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('tenant', 'landlord', 'admin'))
);
CREATE TABLE IF NOT EXISTS rental_private.applications (
  auth_id uuid PRIMARY KEY REFERENCES auth.users(id),
  name text NOT NULL,
  phone text NOT NULL,
  email text NOT NULL,
  house_name text NOT NULL,
  address text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rental_private.viewings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id text NOT NULL,
  landlord_id text NOT NULL,
  room_id text NOT NULL,
  room_name text NOT NULL,
  house_name text NOT NULL,
  name text NOT NULL,
  phone text NOT NULL,
  starts_at timestamptz NOT NULL,
  alternative_at timestamptz,
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','proposed','rejected','cancelled')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rental_private.alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient text NOT NULL,
  kind text NOT NULL DEFAULT 'viewing',
  text_body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX IF NOT EXISTS rental_alerts_recipient_idx ON rental_private.alerts(recipient, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS open_room_viewing ON rental_private.viewings(tenant_id, room_id)
  WHERE status IN ('pending', 'accepted', 'proposed');
CREATE UNIQUE INDEX IF NOT EXISTS approved_host_slot ON rental_private.viewings(landlord_id, starts_at)
  WHERE status = 'accepted';
CREATE INDEX IF NOT EXISTS viewings_host_idx ON rental_private.viewings(landlord_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS viewings_guest_idx ON rental_private.viewings(tenant_id, updated_at DESC);

CREATE OR REPLACE FUNCTION public.rental_account()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  person auth.users%ROWTYPE;
  account rental_private.accounts%ROWTYPE;
  info jsonb;
  full_name text;
  telephone text;
BEGIN
  SELECT * INTO person FROM auth.users WHERE id = auth.uid() AND email_confirmed_at IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cần xác minh email và đăng nhập.'; END IF;
  SELECT * INTO account FROM rental_private.accounts WHERE auth_id = person.id;
  IF NOT FOUND THEN
    info := person.raw_user_meta_data;
    full_name := left(trim(coalesce(info->>'name','')),100);
    telephone := trim(coalesce(info->>'phone',''));
    IF info->>'intent' = 'landlord' THEN
      IF length(full_name) < 2 OR telephone !~ '^[0-9]{10}$' OR length(trim(coalesce(info->>'houseName',''))) < 2 THEN
        RAISE EXCEPTION 'Hồ sơ chủ trọ thiếu thông tin.';
      END IF;
      INSERT INTO rental_private.applications(auth_id,name,phone,email,house_name,address)
      VALUES(person.id,full_name,telephone,person.email,left(trim(info->>'houseName'),150),left(trim(coalesce(info->>'houseAddress','')),400))
      ON CONFLICT (auth_id) DO NOTHING;
      IF FOUND THEN
        INSERT INTO rental_private.alerts(recipient,kind,text_body)
        SELECT profile_id,'application','Có hồ sơ chủ trọ mới: ' || full_name
        FROM rental_private.accounts WHERE role='admin';
      END IF;
      RETURN (SELECT jsonb_build_object('status',status) FROM rental_private.applications WHERE auth_id=person.id);
    ELSIF info->>'intent' = 'tenant' THEN
      IF length(full_name) < 2 OR telephone !~ '^[0-9]{10}$' THEN RAISE EXCEPTION 'Thông tin khách thuê chưa hợp lệ.'; END IF;
      INSERT INTO public.profiles(id,name,email,phone,role,status)
      VALUES(person.id::text,full_name,person.email,telephone,'tenant','active');
      INSERT INTO rental_private.accounts VALUES(person.id,person.id::text,'tenant') RETURNING * INTO account;
    ELSE
      RAISE EXCEPTION 'Tài khoản chưa được liên kết.';
    END IF;
  END IF;
  SELECT jsonb_build_object('status', p.status,'id',p.id,'name',p.name,'email',person.email,'phone',p.phone,
    'role',account.role,'avatar',coalesce(p.avatar,''),'hostCode',p.host_code,'houseName',p.house_name,
    'houseAddress',p.house_address,'landlordId',p.landlord_id,'roomId',p.room_id,'joinedAt',p.created_at)
  INTO info FROM public.profiles p WHERE p.id = account.profile_id;
  RETURN coalesce(info, '{"status":"locked"}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION rental_private.active_account()
RETURNS rental_private.accounts LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result rental_private.accounts%ROWTYPE;
BEGIN
  SELECT a.* INTO result FROM rental_private.accounts a JOIN public.profiles p ON p.id=a.profile_id
  WHERE a.auth_id=auth.uid() AND p.status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Cần đăng nhập tài khoản đã xác thực.'; END IF;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.rental_landlord_requests(decide_id uuid DEFAULT NULL, approve boolean DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor rental_private.accounts := rental_private.active_account(); item rental_private.applications%ROWTYPE;
        owner_id text; host text;
BEGIN
  IF actor.role <> 'admin' THEN RAISE EXCEPTION 'Chỉ quản trị viên có quyền duyệt hồ sơ.'; END IF;
  IF decide_id IS NOT NULL THEN
    SELECT * INTO item FROM rental_private.applications WHERE auth_id=decide_id AND status='pending' FOR UPDATE;
    IF NOT FOUND OR approve IS NULL THEN RAISE EXCEPTION 'Hồ sơ đã được xử lý hoặc không còn tồn tại.'; END IF;
    IF approve THEN
      owner_id := item.auth_id::text;
      host := 'TRX' || upper(substr(replace(owner_id,'-',''),1,10));
      INSERT INTO public.profiles(id,name,email,phone,role,status,host_code,house_name,house_address)
      VALUES(owner_id,item.name,item.email,item.phone,'landlord','active',host,item.house_name,item.address);
      INSERT INTO public.chu_tro(ma_chu_tro,ho_ten,sdt,email,dia_chi,host_code,trang_thai)
      VALUES(owner_id,item.name,item.phone,item.email,item.address,host,'active');
      INSERT INTO public.khu_tro(ma_khu,ma_chu_tro,ten_khu,dia_chi)
      VALUES('khu_' || owner_id,owner_id,item.house_name,item.address);
      INSERT INTO rental_private.accounts VALUES(item.auth_id,owner_id,'landlord');
    END IF;
    UPDATE rental_private.applications SET status=CASE WHEN approve THEN 'approved' ELSE 'rejected' END WHERE auth_id=decide_id;
  END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(rows)) FROM (
    SELECT * FROM rental_private.applications ORDER BY (status='pending') DESC, created_at DESC LIMIT 100
  ) rows),'[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.rental_viewings(
  action text DEFAULT 'list', viewing_id uuid DEFAULT NULL, room_id_arg text DEFAULT NULL,
  guest text DEFAULT NULL, telephone text DEFAULT NULL, visit_time timestamptz DEFAULT NULL,
  backup_time timestamptz DEFAULT NULL, message text DEFAULT ''
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor rental_private.accounts := rental_private.active_account(); selected record;
        item rental_private.viewings%ROWTYPE; next_status text;
BEGIN
  IF actor.role NOT IN ('tenant','landlord') THEN RAISE EXCEPTION 'Tài khoản này không dùng được lịch xem phòng.'; END IF;
  IF action = 'request' AND actor.role = 'tenant' THEN
    IF length(trim(coalesce(guest,''))) NOT BETWEEN 2 AND 100 OR coalesce(telephone,'') !~ '^[0-9]{10}$'
      OR visit_time IS NULL OR visit_time <= now() OR (backup_time IS NOT NULL AND backup_time <= now())
      OR length(coalesce(message,'')) > 500 THEN RAISE EXCEPTION 'Kiểm tra tên, số điện thoại và giờ hẹn trong tương lai.'; END IF;
    SELECT p.ma_chu_tro,p.so_phong,k.ten_khu INTO selected FROM public.phong p
      JOIN public.khu_tro k ON k.ma_khu=p.ma_khu AND k.ma_chu_tro=p.ma_chu_tro
      JOIN public.chu_tro c ON c.ma_chu_tro=p.ma_chu_tro AND c.trang_thai='active'
      WHERE p.ma_phong=room_id_arg AND p.trang_thai='available' FOR SHARE OF p;
    IF NOT FOUND THEN RAISE EXCEPTION 'Phòng đã hết trống hoặc không còn hiển thị.'; END IF;
    UPDATE rental_private.viewings SET status='cancelled',updated_at=now()
      WHERE tenant_id=actor.profile_id AND room_id=room_id_arg AND starts_at < now() AND status IN ('pending','proposed','accepted');
    INSERT INTO rental_private.viewings(tenant_id,landlord_id,room_id,room_name,house_name,name,phone,starts_at,alternative_at,note)
      VALUES(actor.profile_id,selected.ma_chu_tro,room_id_arg,selected.so_phong,selected.ten_khu,trim(guest),telephone,visit_time,backup_time,coalesce(message,''));
    INSERT INTO rental_private.alerts(recipient,text_body) VALUES(selected.ma_chu_tro,'Có yêu cầu xem phòng ' || selected.so_phong);
    RETURN jsonb_build_object('status','pending');
  ELSIF action <> 'list' THEN
    SELECT * INTO item FROM rental_private.viewings WHERE id=viewing_id AND
      ((actor.role='landlord' AND landlord_id=actor.profile_id) OR (actor.role='tenant' AND tenant_id=actor.profile_id)) FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy lịch hẹn.'; END IF;
    next_status := CASE
      WHEN actor.role='landlord' AND item.status='pending' AND action='accept' THEN 'accepted'
      WHEN actor.role='landlord' AND item.status IN ('pending','proposed') AND action='propose' THEN 'proposed'
      WHEN actor.role='landlord' AND item.status IN ('pending','proposed') AND action='reject' THEN 'rejected'
      WHEN actor.role='tenant' AND item.status='proposed' AND action='accept' THEN 'accepted'
      WHEN actor.role='tenant' AND item.status IN ('pending','proposed','accepted') AND action='cancel' THEN 'cancelled' END;
    IF next_status IS NULL THEN RAISE EXCEPTION 'Lịch hẹn đã đổi trạng thái. Hãy tải lại.'; END IF;
    IF next_status = 'proposed' AND (visit_time IS NULL OR visit_time <= now()) THEN RAISE EXCEPTION 'Chọn giờ mới trong tương lai.'; END IF;
    IF next_status IN ('accepted','proposed') AND NOT EXISTS (
      SELECT 1 FROM public.phong WHERE ma_phong=item.room_id AND ma_chu_tro=item.landlord_id AND trang_thai='available'
    ) THEN RAISE EXCEPTION 'Phòng hiện không còn trống.'; END IF;
    IF next_status='accepted' AND item.starts_at <= now() THEN RAISE EXCEPTION 'Giờ hẹn này đã qua.'; END IF;
    UPDATE rental_private.viewings SET status=next_status,
      starts_at=CASE WHEN next_status='proposed' THEN visit_time ELSE starts_at END, updated_at=now() WHERE id=item.id;
    INSERT INTO rental_private.alerts(recipient,text_body) VALUES(
      CASE WHEN actor.role='landlord' THEN item.tenant_id ELSE item.landlord_id END,
      CASE next_status WHEN 'accepted' THEN 'Đã xác nhận lịch xem ' WHEN 'proposed' THEN 'Có đề xuất giờ mới cho '
        WHEN 'rejected' THEN 'Đã từ chối lịch xem ' ELSE 'Đã hủy lịch xem ' END || item.room_name
    );
  END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(rows) - 'tenant_id' - 'landlord_id') FROM (
    SELECT * FROM rental_private.viewings WHERE
      (actor.role='landlord' AND landlord_id=actor.profile_id) OR (actor.role='tenant' AND tenant_id=actor.profile_id)
    ORDER BY starts_at DESC LIMIT 100
  ) rows),'[]'::jsonb);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Đã có yêu cầu cho phòng này hoặc giờ hẹn bị trùng.';
END $$;

CREATE OR REPLACE FUNCTION public.rental_alerts(mark_read boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor rental_private.accounts := rental_private.active_account();
BEGIN
  IF mark_read THEN
    UPDATE rental_private.alerts SET read_at=now() WHERE recipient=actor.profile_id AND read_at IS NULL;
  END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(rows) - 'recipient') FROM (
    SELECT * FROM rental_private.alerts WHERE recipient=actor.profile_id ORDER BY created_at DESC LIMIT 30
  ) rows),'[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.rental_account() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rental_alerts(boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rental_landlord_requests(uuid,boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rental_viewings(text,uuid,text,text,text,timestamptz,timestamptz,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rental_account(), public.rental_alerts(boolean), public.rental_landlord_requests(uuid,boolean),
  public.rental_viewings(text,uuid,text,text,text,timestamptz,timestamptz,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
