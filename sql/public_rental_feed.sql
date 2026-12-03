BEGIN;

ALTER TABLE public.khu_tro ADD COLUMN IF NOT EXISTS anh_bia_url text;
ALTER TABLE public.chu_tro ADD COLUMN IF NOT EXISTS trang_thai varchar(30) DEFAULT 'active';
ALTER TABLE public.phong ADD COLUMN IF NOT EXISTS chi_tiet jsonb;
CREATE INDEX IF NOT EXISTS phong_feed_khu_chu_trang_thai_idx
  ON public.phong (ma_khu, ma_chu_tro, trang_thai, gia_thue);

CREATE OR REPLACE FUNCTION public.tim_day_tro(
  tu_khoa text DEFAULT '', gia_tu numeric DEFAULT NULL, gia_den numeric DEFAULT NULL,
  chi_con_trong boolean DEFAULT false, sap_xep text DEFAULT 'name', bo_qua integer DEFAULT 0
) RETURNS TABLE (
  id text, ten text, dia_chi text, anh_bia text, gia_dien numeric, gia_nuoc numeric,
  so_phong_trong integer, so_phong_thue integer, gia_thap numeric, gia_cao numeric
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT k.ma_khu::text, k.ten_khu::text, k.dia_chi, k.anh_bia_url,
    dien.don_gia, nuoc.don_gia, p.trong, p.thue, p.thap, p.cao
  FROM public.khu_tro k
  JOIN public.chu_tro c ON c.ma_chu_tro = k.ma_chu_tro AND c.trang_thai = 'active'
  LEFT JOIN public.dich_vu dien ON dien.ma_dv = 'dv_dien_' || k.ma_chu_tro
  LEFT JOIN public.dich_vu nuoc ON nuoc.ma_dv = 'dv_nuoc_' || k.ma_chu_tro
  CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE r.trang_thai = 'available')::integer AS trong,
      count(*) FILTER (WHERE r.trang_thai = 'occupied')::integer AS thue,
      min(r.gia_thue) FILTER (WHERE r.gia_thue > 0) AS thap,
      max(r.gia_thue) FILTER (WHERE r.gia_thue > 0) AS cao
    FROM public.phong r
    WHERE r.ma_khu = k.ma_khu AND r.ma_chu_tro = k.ma_chu_tro
      AND r.trang_thai IN ('available', 'occupied')
  ) p
  WHERE (NOT chi_con_trong OR p.trong > 0)
    AND NOT EXISTS (
      SELECT 1 FROM pg_catalog.regexp_split_to_table(pg_catalog.left(pg_catalog.btrim(tu_khoa), 120), '\s+') AS term(word)
      WHERE pg_catalog.strpos(
        pg_catalog.replace(pg_catalog.regexp_replace(normalize(pg_catalog.lower(k.ten_khu || ' ' || coalesce(k.dia_chi, '')), NFD), '[̀-ͯ]', '', 'g'), 'đ', 'd'),
        pg_catalog.replace(pg_catalog.regexp_replace(normalize(pg_catalog.lower(term.word), NFD), '[̀-ͯ]', '', 'g'), 'đ', 'd')
      ) = 0
    )
    AND ((gia_tu IS NULL AND gia_den IS NULL) OR EXISTS (
      SELECT 1 FROM public.phong r
      WHERE r.ma_khu = k.ma_khu AND r.ma_chu_tro = k.ma_chu_tro
        AND r.trang_thai IN ('available', 'occupied')
        AND (NOT chi_con_trong OR r.trang_thai = 'available')
        AND r.gia_thue > 0 AND (gia_tu IS NULL OR r.gia_thue >= gia_tu)
        AND (gia_den IS NULL OR r.gia_thue < gia_den)
    ))
  ORDER BY CASE WHEN sap_xep = 'price' THEN p.thap END ASC NULLS LAST,
           CASE WHEN sap_xep = 'vacancy' THEN p.trong END DESC,
           pg_catalog.lower(k.ten_khu), k.ma_khu
  LIMIT 13 OFFSET greatest(0, coalesce(bo_qua, 0));
$$;

CREATE OR REPLACE FUNCTION public.phong_cong_khai_cua_day(
  day_id text, tinh_trang text DEFAULT 'all', bo_qua integer DEFAULT 0
) RETURNS TABLE (id text, ten text, dien_tich numeric, gia numeric, trang_thai text, anh jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT p.ma_phong::text, p.so_phong::text, p.dien_tich, p.gia_thue,
    p.trang_thai::text, p.chi_tiet -> 'imageUrls'
  FROM public.khu_tro k
  JOIN public.chu_tro c ON c.ma_chu_tro = k.ma_chu_tro AND c.trang_thai = 'active'
  JOIN public.phong p ON p.ma_khu = k.ma_khu AND p.ma_chu_tro = k.ma_chu_tro
  WHERE k.ma_khu = day_id
    AND p.trang_thai IN ('available', 'occupied')
    AND (tinh_trang = 'all' OR p.trang_thai = tinh_trang)
  ORDER BY (p.trang_thai = 'available') DESC, p.so_phong, p.ma_phong
  LIMIT 19 OFFSET greatest(0, coalesce(bo_qua, 0));
$$;

REVOKE ALL ON FUNCTION public.tim_day_tro(text, numeric, numeric, boolean, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.phong_cong_khai_cua_day(text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tim_day_tro(text, numeric, numeric, boolean, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.phong_cong_khai_cua_day(text, text, integer) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';

COMMIT;
