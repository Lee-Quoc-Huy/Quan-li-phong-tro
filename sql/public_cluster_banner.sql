BEGIN;

-- Page through distinct public cluster covers without reading room photos.
CREATE OR REPLACE FUNCTION public.danh_sach_anh_bia_cong_khai(bo_qua integer DEFAULT 0)
RETURNS TABLE (anh_bia text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT k.anh_bia_url
  FROM public.khu_tro k
  JOIN public.chu_tro c ON c.ma_chu_tro = k.ma_chu_tro AND c.trang_thai = 'active'
  WHERE k.anh_bia_url ~* '^https://res[.]cloudinary[.]com/[a-z0-9-]+/image/upload/[^[:space:]?#]+$'
  GROUP BY k.anh_bia_url
  ORDER BY k.anh_bia_url
  LIMIT 100 OFFSET greatest(0, coalesce(bo_qua, 0));
$$;

REVOKE ALL ON FUNCTION public.danh_sach_anh_bia_cong_khai(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.danh_sach_anh_bia_cong_khai(integer) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';

COMMIT;
