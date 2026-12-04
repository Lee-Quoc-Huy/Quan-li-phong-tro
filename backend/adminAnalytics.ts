import type { PoolClient } from 'pg';

export async function readAdminAnalytics(db: PoolClient, days: number) {
  const { rows: [row] } = await db.query(`
    WITH period AS (
      SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS today
    ), days AS (
      SELECT today - $1::int + 1 AS first_day, today FROM period
    ), buckets AS (
      SELECT day::date AS day FROM days, generate_series(first_day, today, interval '1 day') AS day
    ), signups AS (
      SELECT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day,
        count(*) FILTER (WHERE role='landlord')::int AS landlords,
        count(*) FILTER (WHERE role='tenant')::int AS tenants
      FROM public.profiles, days
      WHERE created_at >= first_day::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
      GROUP BY 1
    ), viewed AS (
      SELECT DISTINCT v.tenant_id, v.landlord_id, v.room_id, v.starts_at
      FROM rental_private.viewings v, days
      WHERE v.status='accepted' AND v.starts_at <= now()
        AND v.starts_at >= first_day::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
    ), linked AS (
      SELECT DISTINCT v.tenant_id, v.landlord_id, v.room_id, h.trang_thai='active' AS confirmed
      FROM viewed v JOIN public.hop_dong_thue h ON h.ma_nguoi_thue=v.tenant_id AND h.ma_chu_tro=v.landlord_id
        AND h.ma_phong=v.room_id AND h.ngay_bat_dau >= (v.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
      WHERE h.trang_thai IN ('pending','active')
    ), clusters AS (
      SELECT k.ma_khu AS id, k.ten_khu AS name, k.ma_chu_tro AS "landlordId",
        count(r.ma_phong)::int AS total, count(*) FILTER(WHERE r.trang_thai='occupied')::int AS occupied,
        count(*) FILTER(WHERE r.trang_thai='available')::int AS available
      FROM public.khu_tro k LEFT JOIN public.phong r ON r.ma_khu=k.ma_khu
      GROUP BY k.ma_khu, k.ten_khu, k.ma_chu_tro
      ORDER BY count(r.ma_phong) DESC, k.ma_khu
    ), queue AS (
      (SELECT 'approvals' AS kind, created_at AS since FROM rental_private.applications WHERE status='pending' ORDER BY since LIMIT 1)
      UNION ALL
      (SELECT 'complaints', ngay_ph FROM public.phan_hoi WHERE trang_thai IS DISTINCT FROM 'resolved' ORDER BY ngay_ph LIMIT 1)
      UNION ALL
      (SELECT 'contracts', ngay_bat_dau::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh' FROM public.hop_dong_thue
        WHERE trang_thai='pending' ORDER BY ngay_bat_dau LIMIT 1)
    )
    SELECT now() AS "updatedAt",
      (SELECT jsonb_build_object('landlords',count(*) FILTER(WHERE role='landlord'),
        'tenants',count(*) FILTER(WHERE role='tenant')) FROM public.profiles) AS accounts,
      (SELECT count(*)::int FROM public.khu_tro) AS "clusterCount",
      (SELECT jsonb_build_object('total',count(*),'occupied',count(*) FILTER(WHERE trang_thai='occupied'),
        'available',count(*) FILTER(WHERE trang_thai='available')) FROM public.phong) AS rooms,
      (SELECT coalesce(jsonb_agg(to_jsonb(c)), '[]') FROM (SELECT * FROM clusters LIMIT 100) c) AS clusters,
      (SELECT coalesce(jsonb_agg(to_jsonb(d)), '[]') FROM (
        SELECT h.ma_chu_tro AS "landlordId", coalesce(p.name,'Chưa xác định chủ trọ') AS name, count(*)::int AS count
        FROM public.hop_dong_thue h LEFT JOIN public.profiles p ON p.id=h.ma_chu_tro
        WHERE h.trang_thai='pending' GROUP BY h.ma_chu_tro,p.name ORDER BY count(*) DESC,h.ma_chu_tro LIMIT 12
      ) d) AS drafts,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('date',b.day,'landlords',coalesce(s.landlords,0),
        'tenants',coalesce(s.tenants,0)) ORDER BY b.day), '[]') FROM buckets b LEFT JOIN signups s USING(day)) AS signups,
      jsonb_build_object('viewed',(SELECT count(*) FROM (SELECT DISTINCT tenant_id,landlord_id,room_id FROM viewed) v),
        'assigned',(SELECT count(*) FROM (SELECT DISTINCT tenant_id,landlord_id,room_id FROM linked) l),
        'confirmed',(SELECT count(*) FROM (SELECT DISTINCT tenant_id,landlord_id,room_id FROM linked WHERE confirmed) l)) AS funnel,
      jsonb_build_object('approvals',(SELECT count(*) FROM rental_private.applications WHERE status='pending'),
        'complaints',(SELECT count(*) FROM public.phan_hoi WHERE trang_thai IS DISTINCT FROM 'resolved'),
        'contracts',(SELECT count(*) FROM public.hop_dong_thue WHERE trang_thai='pending')) AS counts,
      (SELECT coalesce(jsonb_object_agg(kind,since),'{}') FROM queue) AS oldest,
      (SELECT jsonb_build_object('issued',coalesce(sum(tong_tien),0),
        'paid',coalesce(sum(tong_tien) FILTER(WHERE trang_thai IN ('paid','verified_by_host')),0),
        'outstanding',coalesce(sum(tong_tien) FILTER(WHERE trang_thai IS NULL OR trang_thai NOT IN ('paid','verified_by_host')),0))
        FROM public.hoa_don, days WHERE ngay_lap BETWEEN first_day AND today) AS invoices
  `, [days]);
  const { rows: [auditTable] } = await db.query("SELECT to_regclass('rental_private.admin_activity') IS NOT NULL AS ready");
  const activity = auditTable.ready ? (await db.query(`SELECT action, actor_id AS actor, target, created_at AS "createdAt"
    FROM rental_private.admin_activity ORDER BY id DESC LIMIT 12`)).rows : null;
  return { ...row, activity };
}
