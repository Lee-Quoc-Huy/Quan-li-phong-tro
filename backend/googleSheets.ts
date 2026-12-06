import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { GoogleSheetState } from '../shared/googleSheets';

type Connection = {
  landlord_id: string;
  webhook_url: string;
  connection_key: string;
  spreadsheet_url: string;
  cluster_id: string | null;
  auto_sync: boolean;
  revision: string;
  synced_revision: string;
  lease_id: string;
  lease_until: Date | null;
  last_success_at: Date | null;
  last_error: string | null;
};

export class GoogleSheetError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function sheetState(db: PoolClient, owner: string): Promise<GoogleSheetState> {
  const { rows: [setting] } = await db.query<Connection>(
    'SELECT * FROM rental_private.google_sheet_connections WHERE landlord_id=$1', [owner]);
  const { rows: clusters } = await db.query<{ id: string; name: string }>(
    'SELECT ma_khu AS id, ten_khu AS name FROM public.khu_tro WHERE ma_chu_tro=$1 ORDER BY ten_khu, ma_khu', [owner]);
  return {
    connected: Boolean(setting),
    webhookUrl: setting?.webhook_url ?? '',
    spreadsheetUrl: setting?.spreadsheet_url ?? '',
    clusterId: setting?.cluster_id ?? '',
    clusters,
    autoSync: setting?.auto_sync ?? true,
    pending: Boolean(setting && setting.revision !== setting.synced_revision),
    syncing: Boolean(setting?.lease_until && setting.lease_until.getTime() > Date.now()),
    lastSuccessAt: setting?.last_success_at?.toISOString() ?? null,
    lastError: setting?.last_error ?? null,
  };
}

async function callAppsScript(url: string, request: object) {
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[a-zA-Z0-9_-]{8,200}\/exec$/.test(url)) {
    throw new GoogleSheetError(400, 'Nhập URL triển khai Apps Script kết thúc bằng /exec.');
  }
  const signal = AbortSignal.timeout(20_000);
  try {
    let reply = await fetch(url, {
      method: 'POST', redirect: 'manual', signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    if (reply.status === 302 || reply.status === 303) {
      const redirect = new URL(reply.headers.get('location') || '');
      if (redirect.origin !== 'https://script.googleusercontent.com' || redirect.pathname !== '/macros/echo') throw new Error();
      await reply.body?.cancel();
      reply = await fetch(redirect, { redirect: 'error', signal });
    }
    if (!reply.ok || !reply.headers.get('content-type')?.includes('application/json')) throw new Error();
    const result = await reply.json();
    if (result?.ok !== true || result.version !== 1) {
      const reason = result?.code === 'ACCESS' ? 'Mã kết nối không đúng hoặc Sheet đã ghép với tài khoản khác.'
        : result?.code === 'TAB_EXISTS' ? 'Tên tab WLDT đã có dữ liệu. Đổi tên tab cũ hoặc chọn một Sheet mới.'
        : 'Apps Script chưa xác nhận thao tác. Kiểm tra phiên bản triển khai và nhật ký Apps Script.';
      throw new GoogleSheetError(502, reason);
    }
    return result;
  } catch (error) {
    if (error instanceof GoogleSheetError) throw error;
    throw new GoogleSheetError(502, 'Không nhận được phản hồi từ Apps Script. Kiểm tra URL và quyền triển khai.');
  }
}

export async function configureSheet(db: PoolClient, owner: string, body: Record<string, unknown>, save: boolean) {
  const webhookUrl = typeof body.webhookUrl === 'string' ? body.webhookUrl.trim() : '';
  const clusterId = typeof body.clusterId === 'string' ? body.clusterId : '';
  const { rows: [previous] } = await db.query<Connection>(
    'SELECT * FROM rental_private.google_sheet_connections WHERE landlord_id=$1', [owner]);
  const key = typeof body.key === 'string' && body.key.trim()
    ? body.key.trim() : previous?.webhook_url === webhookUrl ? previous.connection_key : '';
  if (!/^[a-zA-Z0-9_-]{32,128}$/.test(key)) {
    throw new GoogleSheetError(400, 'Nhập mã kết nối từ 32 đến 128 ký tự gồm chữ, số, dấu gạch ngang hoặc gạch dưới.');
  }
  if (clusterId && !(await db.query('SELECT 1 FROM public.khu_tro WHERE ma_khu=$1 AND ma_chu_tro=$2', [clusterId, owner])).rowCount) {
    throw new GoogleSheetError(400, 'Hãy chọn dãy trọ thuộc tài khoản của bạn.');
  }
  const result = await callAppsScript(webhookUrl, { action: save ? 'connect' : 'ping', key, owner });
  const spreadsheetUrl = result.spreadsheetUrl;
  if (typeof spreadsheetUrl !== 'string' || !/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[a-zA-Z0-9_-]+\/edit$/.test(spreadsheetUrl)) {
    throw new GoogleSheetError(502, 'Apps Script chưa trả về link Google Sheet hợp lệ.');
  }
  if (!save) return { spreadsheetUrl };
  const updated = await db.query(`INSERT INTO rental_private.google_sheet_connections AS current
    (landlord_id, webhook_url, connection_key, spreadsheet_url, cluster_id, auto_sync)
    VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (landlord_id) DO UPDATE SET webhook_url=$2, connection_key=$3, spreadsheet_url=$4,
      cluster_id=$5, auto_sync=$6, revision=current.revision+1, due_at=now(), last_error=NULL,
      last_success_at=CASE WHEN current.spreadsheet_url=$4 AND current.cluster_id IS NOT DISTINCT FROM $5 THEN current.last_success_at END
    WHERE current.lease_until IS NULL OR current.lease_until <= now()`,
    [owner, webhookUrl, key, spreadsheetUrl, clusterId || null, body.autoSync === true]);
  if (!updated.rowCount) throw new GoogleSheetError(409, 'Đang đồng bộ. Thử lưu lại khi hoàn tất.');
  return sheetState(db, owner);
}

export async function disconnectSheet(db: PoolClient, owner: string) {
  const deleted = await db.query(`DELETE FROM rental_private.google_sheet_connections
    WHERE landlord_id=$1 AND (lease_until IS NULL OR lease_until <= now())`, [owner]);
  if (!deleted.rowCount && (await sheetState(db, owner)).connected) {
    throw new GoogleSheetError(409, 'Đang đồng bộ. Thử ngắt kết nối khi hoàn tất.');
  }
  return sheetState(db, owner);
}

const statusLabels: Record<string, string> = {
  available: 'Còn trống', occupied: 'Đang thuê', maintenance: 'Bảo trì',
  active: 'Đã xác nhận', terminated: 'Đã thanh lý', expired: 'Hết hạn', cancelled: 'Đã hủy',
  pending: 'Chờ thanh toán', paid: 'Đã thanh toán', verified_by_host: 'Chủ trọ đã xác nhận',
  pending_verification: 'Chờ xác nhận', overdue: 'Quá hạn', rejected: 'Bị từ chối',
};
const label = (status: string) => statusLabels[status] ?? status ?? '';
const numeric = (value: unknown) => value == null || value === '' || !Number.isFinite(Number(value)) ? '' : Number(value);

async function readSnapshot(pool: Pool, setting: Connection, includeIdentity: boolean) {
  const identityColumns = includeIdentity ? `, nullif(btrim(p.id_card),'') AS id_card,
    identity.data->>'birth' AS birth` : '';
  const identityJoin = includeIdentity ? `LEFT JOIN rental_private.contract_identity identity ON identity.profile_id=p.id` : '';
  const recoveryProtection = includeIdentity ? `, protected_recovery AS (
    INSERT INTO rental_private.contract_identity AS identity (profile_id, id_card_exported)
    SELECT DISTINCT id, true FROM tenants WHERE id_card IS NOT NULL
    ON CONFLICT (profile_id) DO UPDATE SET id_card_exported=true
    WHERE NOT identity.id_card_exported
    RETURNING profile_id
  )` : '';
  const { rows: [data] } = await pool.query(`
    WITH owned_rooms AS (
      SELECT r.ma_phong, r.so_phong, r.trang_thai, r.dien_tich, r.gia_thue,
        r.chi_tiet->>'currentTenantId' AS tenant_id,
        coalesce(k.ten_khu, 'Chưa gán dãy') AS cluster
      FROM public.phong r
      LEFT JOIN public.khu_tro k ON k.ma_khu = coalesce(r.ma_khu, 'khu_' || $1) AND k.ma_chu_tro=$1
      WHERE r.ma_chu_tro=$1 AND ($2::text IS NULL OR k.ma_khu=$2)
    ), tenants AS (
      SELECT p.id, p.name, p.phone, r.cluster, r.so_phong ${identityColumns}
      FROM public.profiles p JOIN owned_rooms r ON r.ma_phong=p.room_id OR (p.room_id IS NULL AND r.tenant_id=p.id)
      ${identityJoin}
      WHERE p.landlord_id=$1 AND p.role='tenant' AND r.trang_thai='occupied'
      ${includeIdentity ? 'ORDER BY p.id FOR UPDATE OF p' : ''}
    ) ${recoveryProtection}, contracts AS (
      SELECT h.ma_hd, coalesce(h.chi_tiet->>'contractCode',h.ma_hd) AS code,
        coalesce(r.so_phong,h.chi_tiet->>'roomNumber') AS room,
        coalesce(r.cluster,'Chưa gán dãy') AS cluster,
        coalesce(nullif(btrim(h.chi_tiet->>'tenantName'),''),
          nullif(btrim(p.name),''), nullif(btrim(legacy.ho_ten),''),
          'Chưa có tên trong hồ sơ') AS tenant,
        h.ngay_bat_dau::text AS starts,
        h.ngay_ket_thuc::text AS ends, h.tien_thue_thang, h.tien_coc, h.trang_thai
      FROM public.hop_dong_thue h LEFT JOIN owned_rooms r ON r.ma_phong=h.ma_phong
      LEFT JOIN public.profiles p ON p.id=h.ma_nguoi_thue AND p.role='tenant'
      LEFT JOIN public.nguoi_thue legacy ON legacy.ma_nt=h.ma_nguoi_thue
      WHERE h.ma_chu_tro=$1 AND h.trang_thai <> 'pending' AND ($2 IS NULL OR r.ma_phong IS NOT NULL)
    ), invoices AS (
      SELECT i.ma_hdon, coalesce(r.cluster,'Chưa gán dãy') AS cluster,
        coalesce(r.so_phong,i.chi_tiet->>'roomNumber') AS room,
        i.thang_nam, i.trang_thai, i.tong_tien, i.ngay_lap::text AS issued,
        i.chi_tiet->>'electricityUsed' AS electricity, i.chi_tiet->>'electricityTotal' AS electricity_total,
        i.chi_tiet->>'waterUsed' AS water, i.chi_tiet->>'waterTotal' AS water_total
      FROM public.hoa_don i
      LEFT JOIN public.hop_dong_thue h ON h.ma_hd=i.ma_hd
      LEFT JOIN public.phong source_room ON source_room.ma_phong=coalesce(i.ma_phong,h.ma_phong,i.chi_tiet->>'roomId')
      LEFT JOIN owned_rooms r ON r.ma_phong=source_room.ma_phong
      WHERE coalesce(i.ma_chu_tro,h.ma_chu_tro,source_room.ma_chu_tro)=$1
        AND ($2 IS NULL OR r.ma_phong IS NOT NULL)
        AND (h.ma_chu_tro IS NULL OR h.ma_chu_tro=$1)
        AND (source_room.ma_chu_tro IS NULL OR source_room.ma_chu_tro=$1)
    )
    SELECT
      coalesce((SELECT jsonb_agg(r ORDER BY r.cluster,r.so_phong,r.ma_phong) FROM owned_rooms r),'[]') AS rooms,
      coalesce((SELECT jsonb_agg(t ORDER BY t.cluster,t.so_phong,t.id) FROM tenants t),'[]') AS tenants,
      coalesce((SELECT jsonb_agg(c ORDER BY c.starts DESC,c.ma_hd) FROM contracts c),'[]') AS contracts,
      coalesce((SELECT jsonb_agg(i ORDER BY i.issued DESC,i.ma_hdon) FROM invoices i),'[]') AS invoices
  `, [setting.landlord_id, setting.cluster_id]);
  return {
    rooms: data.rooms.map(r => [r.cluster, r.so_phong, label(r.trang_thai), numeric(r.dien_tich), numeric(r.gia_thue), r.ma_phong]),
    tenants: data.tenants.map(t => includeIdentity
      ? [t.cluster, t.so_phong, t.name, t.phone, t.birth ?? '', t.id_card ?? '', t.id]
      : [t.cluster, t.so_phong, t.name, t.phone, t.id]),
    contracts: data.contracts.map(c => [c.cluster, c.room, c.code, c.tenant, label(c.trang_thai), c.starts, c.ends, numeric(c.tien_thue_thang), numeric(c.tien_coc), c.ma_hd]),
    invoices: data.invoices.map(i => [i.cluster, i.room, i.thang_nam, label(i.trang_thai), numeric(i.electricity), numeric(i.electricity_total),
      numeric(i.water), numeric(i.water_total), numeric(i.tong_tien), i.issued, i.ma_hdon]),
  };
}

async function runSheetSync(pool: Pool, owner?: string) {
  const lease = randomUUID();
  const { rows: [setting] } = await pool.query<Connection>(`
    WITH candidate AS (
      SELECT g.landlord_id FROM rental_private.google_sheet_connections g
      JOIN public.profiles p ON p.id=g.landlord_id AND p.role='landlord' AND p.status='active'
      WHERE (g.lease_until IS NULL OR g.lease_until <= now())
        AND (g.landlord_id=$1 OR ($1 IS NULL AND g.auto_sync AND g.revision <> g.synced_revision AND g.due_at <= now()))
      ORDER BY g.due_at LIMIT 1 FOR UPDATE OF g SKIP LOCKED
    )
    UPDATE rental_private.google_sheet_connections g SET lease_id=$2, lease_until=now()+interval '2 minutes'
    FROM candidate WHERE g.landlord_id=candidate.landlord_id RETURNING g.*`, [owner ?? null, lease]);
  if (!setting) {
    if (owner) throw new GoogleSheetError(409, 'Hãy lưu kết nối Google Sheet hoặc chờ lượt đồng bộ hiện tại hoàn tất.');
    return;
  }
  try {
    const endpoint = { owner: setting.landlord_id, key: setting.connection_key };
    const script = await callAppsScript(setting.webhook_url, { ...endpoint, action: 'ping' });
    const tables = await readSnapshot(pool, setting, script.tenantProfileColumns === 2);
    await callAppsScript(setting.webhook_url, { ...endpoint, action: 'sync', tables });
    await pool.query(`UPDATE rental_private.google_sheet_connections SET synced_revision=$3,
      last_success_at=now(), last_error=NULL, lease_until=NULL, lease_id=NULL,
      due_at=CASE WHEN revision <> $3 THEN now()+interval '30 seconds' ELSE now() END
      WHERE landlord_id=$1 AND lease_id=$2`, [setting.landlord_id, lease, setting.revision]);
  } catch (error) {
    const failure = error instanceof GoogleSheetError ? error : new GoogleSheetError(503, 'Chưa đọc hoặc lưu được trạng thái đồng bộ từ Supabase.');
    await pool.query(`UPDATE rental_private.google_sheet_connections SET lease_id=NULL, lease_until=NULL,
      last_error=$3, due_at=now()+interval '5 minutes' WHERE landlord_id=$1 AND lease_id=$2`,
      [setting.landlord_id, lease, failure.message]);
    if (owner) throw failure;
  }
}

export function startSheetWorker(pool: Pool) {
  let running = false;
  let report = true;
  let retryAfter = 0;
  const timer = setInterval(async () => {
    if (running || Date.now() < retryAfter) return;
    running = true;
    try {
      await runSheetSync(pool);
      report = true;
    } catch (error) {
      if (report) console.error('Google Sheets worker unavailable:', (error as { code?: string }).code || 'unknown');
      report = false;
      retryAfter = Date.now() + 60_000;
    } finally { running = false; }
  }, 15_000);
  timer.unref();
}

export const syncSheetNow = (pool: Pool, owner: string) => runSheetSync(pool, owner);
