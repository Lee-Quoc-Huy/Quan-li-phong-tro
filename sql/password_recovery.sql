BEGIN;

CREATE OR REPLACE FUNCTION rental_private.protect_recovery_id_card()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND NEW.id_card IS DISTINCT FROM OLD.id_card THEN
    RAISE EXCEPTION 'Số CCCD chỉ được cập nhật qua máy chủ.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_recovery_id_card ON public.profiles;
CREATE TRIGGER protect_recovery_id_card BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION rental_private.protect_recovery_id_card();

COMMIT;
