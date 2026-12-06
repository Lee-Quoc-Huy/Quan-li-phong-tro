import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { compare as bcryptCompare } from 'bcryptjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';
import { readAdminAnalytics } from './adminAnalytics';
import express from 'express';
import { identityPhotoStore } from './contractIdentityPhotos';
import { configureSheet, disconnectSheet, GoogleSheetError, sheetState, startSheetWorker, syncSheetNow } from './googleSheets';
import { hasNewPasswordLength, passwordLengthLabel } from '../shared/passwordPolicy.mjs';

const hashPassword = promisify(scrypt);
const sessionAge = 8 * 60 * 60 * 1000;
const cookieName = 'wldt_web_session';
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/api/account' });
const profileSql = `SELECT p.id, p.name, p.role, p.status, c.email, p.phone, p.age,
  coalesce(p.avatar, '') AS avatar, p.id_card AS "idCard", p.created_at AS "joinedAt", p.hometown,
  p.host_code AS "hostCode", p.landlord_id AS "landlordId", p.room_id AS "roomId",
  p.house_name AS "houseName", p.house_address AS "houseAddress", p.license_tier AS "licenseTier"
  FROM rental_private.web_credentials c JOIN public.profiles p ON p.id = c.profile_id`;

const procedures = new Map([
  ['rental_admin_remove', ['target_id', 'confirm_all']],
  ['rental_admin_account_status', ['target_id', 'new_status']],
  ['rental_admin_features', ['target_id', 'flags']],
  ['rental_admin_resolve_complaint', ['complaint_id', 'response']],
  ['rental_admin_alarm', ['reason']],
  ['rental_admin_profile', ['changes']],
  ['rental_landlord_requests', ['decide_id', 'approve']],
  ['rental_alert_snapshot', ['mark_read']],
  ['rental_viewings', ['action', 'viewing_id', 'room_id_arg', 'guest', 'telephone', 'visit_time', 'backup_time', 'message']],
]);

class AdminError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function sessionHash(req: Request) {
  const token = req.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  return token && /^[0-9a-f]{64}$/.test(token) ? digest(token) : undefined;
}

function validPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200;
}

function validNewPassword(value: unknown): value is string {
  return typeof value === 'string' && hasNewPasswordLength(value);
}

const validContractDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function emailIdentifier(value: unknown) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AdminError(400, 'Nhập email hợp lệ.');
  return email;
}

function adminPool() {
  const connectionString = process.env.ADMIN_DATABASE_URL;
  if (!connectionString) return null;
  try {
    const url = new URL(connectionString);
    if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') throw new Error();
    const supabaseHost = url.hostname.endsWith('.pooler.supabase.com') || /^db\.[a-z0-9]+\.supabase\.co$/.test(url.hostname);
    const caFile = process.env.ADMIN_DATABASE_CA_FILE || (supabaseHost ? resolve('backend/supabase-root-2021.crt') : undefined);
    const ssl = process.env.NODE_ENV === 'production' ? {
      rejectUnauthorized: true,
      ca: caFile ? readFileSync(caFile, 'utf8') : undefined,
    } : undefined;
    if (ssl) {
      for (const parameter of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat']) url.searchParams.delete(parameter);
    }
    return new Pool({ connectionString: url.href, ssl, max: 3, connectionTimeoutMillis: 5000, idleTimeoutMillis: 20000 });
  } catch {
    console.error('Admin database configuration is invalid.');
    return null;
  }
}

async function matches(password: string, salt: string, hash: string) {
  return timingSafeEqual(await hashPassword(password, salt, 64) as Buffer, Buffer.from(hash, 'hex'));
}

async function addCredentials(db: PoolClient, profileId: string, email: string, password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = (await hashPassword(password, salt, 64) as Buffer).toString('hex');
  await db.query('INSERT INTO rental_private.web_credentials (profile_id,email,salt,password_hash) VALUES ($1,$2,$3,$4)',
    [profileId, email, salt, hash]);
}

async function credentialsForLogin(db: PoolClient, email: string, password: string): Promise<string | null> {
  const { rows: [existing] } = await db.query(
    'SELECT profile_id, salt, password_hash FROM rental_private.web_credentials WHERE email = $1 FOR UPDATE', [email]);
  if (existing) return await matches(password, existing.salt, existing.password_hash) ? existing.profile_id : null;

  // A matching email alone is not proof of ownership of an old app profile.
  const { rows: legacy } = await db.query(`
    SELECT u.encrypted_password, coalesce(p.id, a.auth_id::text) AS profile_id, p.id AS existing_id,
      a.name, a.phone, a.status AS application_status, a.house_name, a.address
    FROM auth.users u
    LEFT JOIN rental_private.accounts link ON link.auth_id = u.id
    LEFT JOIN public.profiles p ON p.id = coalesce(link.profile_id, u.id::text)
    LEFT JOIN rental_private.applications a ON a.auth_id = u.id
    WHERE lower(u.email) = $1 AND u.email_confirmed_at IS NOT NULL
      AND ((p.id IS NOT NULL AND (p.role <> 'admin' OR link.role = 'admin')) OR (p.id IS NULL AND a.auth_id IS NOT NULL))
    LIMIT 2`, [email]);
  const user = legacy.length === 1 ? legacy[0] : undefined;
  if (!user?.encrypted_password || !/^\$2[aby]\$/.test(user.encrypted_password)) return null;
  if (!(await bcryptCompare(password, user.encrypted_password.replace(/^\$2y\$/, '$2b$')))) return null;

  if (!user.existing_id) {
    if (user.application_status !== 'pending' && user.application_status !== 'rejected') return null;
    await db.query(`INSERT INTO public.profiles (id,name,email,phone,role,status,house_name,house_address)
      VALUES ($1,$2,$3,$4,'landlord',$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
      [user.profile_id, user.name, email, user.phone, user.application_status === 'pending' ? 'pending_approval' : 'rejected', user.house_name, user.address]);
  }
  await addCredentials(db, user.profile_id, email, password);
  return user.profile_id;
}

async function createSession(db: PoolClient, profileId: string, res: Response) {
  const token = randomBytes(32).toString('hex');
  await db.query('DELETE FROM rental_private.web_sessions WHERE expires_at <= now()');
  await db.query('INSERT INTO rental_private.web_sessions VALUES ($1, $2, $3)', [digest(token), profileId, new Date(Date.now() + sessionAge)]);
  return () => res.cookie(cookieName, token, { ...cookieOptions(), maxAge: sessionAge });
}

export function accountRouter() {
  let operationalErrors = 0;
  let uploadErrors = 0;
  const uploadReports = new Map<string, number>();
  const router = Router();
  const pool = adminPool();
  pool?.on('error', (error) => console.error('Admin database connection closed:', (error as { code?: string }).code));
  if (pool) startSheetWorker(pool);

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'GET' && req.path === '/session' && !sessionHash(req)) {
      res.json({ data: null });
      return;
    }
    const photoUpload = req.method === 'POST' && /^\/contract-identity-photo\/(front|back)$/.test(req.path) && req.is('image/jpeg');
    if (req.method !== 'GET' && ((!req.is('application/json') && !photoUpload) || req.get('X-WLDT-Account') !== '1')) {
      res.status(403).json({ message: 'Yêu cầu quản trị không hợp lệ.' });
      return;
    }
    next();
  });

  function route(action: (req: Request, res: Response, db: PoolClient) => Promise<{ data: unknown; afterCommit?: () => unknown }>) {
    return async (req: Request, res: Response) => {
      if (!pool) { res.status(503).json({ message: 'Chưa cấu hình ADMIN_DATABASE_URL trên máy chủ.' }); return; }
      let db: PoolClient | undefined;
      try {
        db = await pool.connect();
        await db.query('BEGIN');
        await db.query("SET LOCAL statement_timeout = '15s'");
        const result = await action(req, res, db);
        await db.query('COMMIT');
        db.release();
        db = undefined;
        await result.afterCommit?.();
        if (!res.headersSent) res.json({ data: result.data });
      } catch (error) {
        await db?.query('ROLLBACK').catch(() => {});
        if (error instanceof AdminError || error instanceof GoogleSheetError) {
          res.status(error.status).json({ message: error.message });
          return;
        }
        const problem = error as { code?: string; message?: string };
        if (problem.code === '42P01' && req.path.startsWith('/contract-identity-photo/')) {
          res.status(503).json({ message: 'Cần chạy SQL cập nhật ảnh CCCD trên Supabase.' });
          return;
        }
        if (problem.code === '42P01' && req.path.startsWith('/google-sheets')) {
          res.status(503).json({ message: 'Cần chạy SQL cập nhật Google Sheets trên Supabase.' });
          return;
        }
        if (problem.code !== '42501' && problem.code !== 'P0001') operationalErrors++;
        console.error('Admin operation failed:', problem.code || 'database unavailable');
        const details = problem.code === 'P0001' ? problem.message : undefined;
        res.status(problem.code === '42501' ? 401 : 503).json({ message: details || 'Không thể hoàn tất thao tác quản trị trên cơ sở dữ liệu.' });
      } finally { db?.release(); }
    };
  }

  async function requireSession(req: Request, db: PoolClient) {
    const hash = sessionHash(req);
    if (!hash) throw new AdminError(401, 'Hãy đăng nhập.');
    const { rows: [profile] } = await db.query(`${profileSql}
      JOIN rental_private.web_sessions s ON s.profile_id = c.profile_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND p.status = 'active'`, [hash]);
    if (!profile) throw new AdminError(401, 'Phiên đăng nhập đã hết hạn.');
    return { hash, profile };
  }

  async function sheetOwner(req: Request, db: PoolClient) {
    const { profile } = await requireSession(req, db);
    if (profile.role !== 'landlord') throw new AdminError(403, 'Kết nối Google Sheet chỉ dành cho chủ trọ.');
    return profile.id as string;
  }

  router.get('/google-sheets', route(async (req, _res, db) => ({
    data: await sheetState(db, await sheetOwner(req, db)),
  })));

  router.post('/google-sheets/:action', route(async (req, _res, db) => {
    const owner = await sheetOwner(req, db);
    switch (req.params.action) {
      case 'test':
      case 'save':
        return { data: await configureSheet(db, owner, req.body ?? {}, req.params.action === 'save') };
      case 'disconnect':
        return { data: await disconnectSheet(db, owner) };
      case 'sync':
        return { data: null, afterCommit: async () => { await syncSheetNow(pool!, owner); } };
      default:
        throw new AdminError(404, 'Thao tác Google Sheet không tồn tại.');
    }
  }));

  router.get('/admin-analytics', route(async (req, _res, db) => {
    const { profile } = await requireSession(req, db);
    if (profile.role !== 'admin') throw new AdminError(403, 'Mục thống kê chỉ dành cho quản trị viên.');
    const days = Number(req.query.days ?? 30);
    if (![7, 30, 90].includes(days)) throw new AdminError(400, 'Khoảng thời gian không hợp lệ.');
    return { data: { ...await readAdminAnalytics(db, days), operationalErrors, uploadErrors } };
  }));

  router.post('/upload-failure', route(async (req, _res, db) => {
    const { profile } = await requireSession(req, db);
    if (profile.role !== 'landlord') throw new AdminError(403, 'Thao tác chỉ dành cho chủ trọ.');
    const now = Date.now();
    for (const [id, timestamp] of uploadReports) {
      if (now - timestamp >= 60_000) uploadReports.delete(id);
    }
    if (!uploadReports.has(profile.id) && uploadReports.size < 1000) {
      uploadReports.set(profile.id, now);
      uploadErrors++;
    }
    return { data: null };
  }));

  const contractFields = `SELECT h.*, h.ngay_bat_dau::text AS start_iso, h.ngay_ket_thuc::text AS end_iso, h.ma_chu_tro AS owner_id, r.so_phong
    FROM public.hop_dong_thue h LEFT JOIN public.phong r ON r.ma_phong = h.ma_phong`;
  const contractJson = (row: any) => ({
    contractCode: `HĐ-${row.ma_hd}`, tenantName: 'Khách thuê', tenantPhone: '', tenantIdCard: '', landlordName: 'Chủ trọ',
    roomNumber: row.so_phong || row.ma_phong, prepaidMonthsRemaining: 0, signedAt: '', terms: [], ...row.chi_tiet,
    id: row.ma_hd, tenantId: row.ma_nguoi_thue, landlordId: row.owner_id, roomId: row.ma_phong,
    startDate: row.start_iso, endDate: row.end_iso,
    monthlyRent: Number(row.tien_thue_thang ?? 0), depositAmount: Number(row.tien_coc ?? 0), status: row.trang_thai,
  });

  router.get('/contracts', route(async (req, _res, db) => {
    const { profile } = await requireSession(req, db);
    const { rows } = await db.query(`${contractFields} WHERE ($2 = 'landlord' AND h.ma_chu_tro = $1)
      OR ($2 = 'tenant' AND h.ma_nguoi_thue = $1 AND (h.trang_thai = 'active'
        OR (h.trang_thai IN ('expired','terminated') AND nullif(h.chi_tiet->>'signedAt', '') IS NOT NULL)))
      ORDER BY h.ngay_bat_dau DESC, h.ma_hd DESC`, [profile.id, profile.role]);
    return { data: rows.map(contractJson) };
  }));

  router.get('/contract-identity', route(async (req, _res, db) => {
    const { profile } = await requireSession(req, db);
    if (!['tenant', 'landlord'].includes(profile.role)) throw new AdminError(403, 'Hồ sơ này chỉ dùng cho hai bên thuê trọ.');
    const id = req.query.contractId;
    const { rows: [self] } = await db.query('SELECT data FROM rental_private.contract_identity WHERE profile_id=$1', [profile.id]);
    if (id === undefined) return { data: self?.data ?? {} };
    if (profile.role !== 'landlord' || typeof id !== 'string') throw new AdminError(403, 'Bạn không có quyền xem hồ sơ này.');
    const { rows: [draft] } = await db.query(`SELECT identity.data, r.chi_tiet AS room
      FROM public.hop_dong_thue h LEFT JOIN public.phong r ON r.ma_phong=h.ma_phong AND r.ma_chu_tro=h.ma_chu_tro
      LEFT JOIN rental_private.contract_identity_share shared ON shared.request_id = h.chi_tiet->>'requestId'
        AND shared.tenant_id = h.ma_nguoi_thue AND shared.landlord_id = h.ma_chu_tro
      LEFT JOIN rental_private.contract_identity identity ON identity.profile_id = shared.tenant_id
      WHERE h.ma_hd=$1 AND h.ma_chu_tro=$2 AND h.trang_thai='pending'`, [id, profile.id]);
    if (!draft) throw new AdminError(403, 'Bạn không có quyền xem hồ sơ này.');
    return { data: { landlord: self?.data ?? {}, tenant: draft.data ?? {}, room: {
      rentalType: draft.room?.rentalType, maxOccupants: draft.room?.maxOccupants, parkingFee: draft.room?.parkingFee,
    } } };
  }));

  router.get('/contract-identity-status', route(async (req, _res, db) => {
    const { profile } = await requireSession(req, db);
    const { rows: [identity] } = await db.query('SELECT data FROM rental_private.contract_identity WHERE profile_id=$1', [profile.id]);
    const data = identity?.data ?? {};
    return { data: { complete: Boolean(profile.name && profile.phone && profile.idCard && data.birth && data.idDate && data.idPlace && data.address) } };
  }));

  router.all('/contract-identity-photo/:side', express.raw({ type: 'image/jpeg', limit: '1mb' }), route(async (req, res, db) => {
    const { profile } = await requireSession(req, db);
    if (!['tenant', 'landlord'].includes(profile.role)) throw new AdminError(403, 'Mục ảnh CCCD chỉ dành cho chủ trọ và khách thuê.');
    const side = req.params.side;
    if (side !== 'front' && side !== 'back') throw new AdminError(404, 'Không tìm thấy mặt CCCD.');
    const path = `${digest(profile.id)}/${side}.jpg`;
    const sendPhoto = (image: Buffer) => ({
      data: null,
      afterCommit: () => { res.set('X-Content-Type-Options', 'nosniff').type('jpeg').send(image); },
    });
    if (req.method === 'GET') {
      const { rows: [saved] } = await db.query(
        'SELECT image FROM rental_private.contract_identity_photo WHERE profile_id=$1 AND side=$2', [profile.id, side]);
      if (saved?.image) return sendPhoto(Buffer.from(saved.image));
      const store = identityPhotoStore();
      // A null row records an explicit deletion and masks any legacy copy.
      if (saved || !store) throw new AdminError(404, 'Chưa có ảnh.');
      const photo = await store.fetch(path, {}, true);
      if (photo.status === 404 || (photo.status === 400 && String((await photo.json().catch(() => null))?.statusCode) === '404')) {
        throw new AdminError(404, 'Chưa có ảnh.');
      }
      if (!photo.ok) throw new AdminError(503, 'Chưa đọc được ảnh CCCD.');
      return sendPhoto(Buffer.from(await photo.arrayBuffer()));
    }
    if (req.method !== 'POST') throw new AdminError(405, 'Phương thức không được hỗ trợ.');
    await db.query('SELECT 1 FROM public.profiles WHERE id=$1 FOR UPDATE', [profile.id]);
    await requireSession(req, db);
    const remove = req.is('application/json') && req.body?.remove === true;
    const photo = remove ? null : req.body;
    if (!remove && (!Buffer.isBuffer(photo) || photo.length < 4 || photo.length > 1048576
      || !photo.subarray(0, 3).equals(Buffer.from([255, 216, 255])) || photo.readUInt16BE(photo.length - 2) !== 0xffd9)) {
      throw new AdminError(400, 'Ảnh phải là JPEG và tối đa 1 MB.');
    }
    if (remove) {
      const store = identityPhotoStore();
      if (store) {
        const removed = await store.remove(path);
        if (!removed.ok && removed.status !== 404) throw new AdminError(503, 'Chưa xóa được ảnh CCCD cũ.');
      }
    } else {
      await db.query(`INSERT INTO rental_private.contract_identity(profile_id,has_identity_photos) VALUES($1,true)
        ON CONFLICT(profile_id) DO UPDATE SET has_identity_photos=true`, [profile.id]);
    }
    await db.query(`INSERT INTO rental_private.contract_identity_photo(profile_id,side,image) VALUES($1,$2,$3)
      ON CONFLICT(profile_id,side) DO UPDATE SET image=excluded.image`, [profile.id, side, photo]);
    return { data: null };
  }));

  router.post('/contracts-join', route(async (req, _res, db) => {
    const { profile } = await requireSession(req, db);
    if (profile.role !== 'tenant') throw new AdminError(403, 'Chỉ khách thuê có thể gửi mã chủ trọ.');
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    if (!code || code.length > 20) throw new AdminError(400, 'Nhập mã chủ trọ hợp lệ.');
    const { rows: owners } = await db.query("SELECT id, name FROM public.profiles WHERE role='landlord' AND status='active' AND upper(host_code)=$1 LIMIT 2", [code]);
    if (owners.length !== 1) throw new AdminError(400, 'Không tìm thấy mã chủ trọ hợp lệ.');
    const owner = owners[0];
    const { rows: [tenant] } = await db.query('SELECT room_id, landlord_id FROM public.profiles WHERE id=$1 FOR UPDATE', [profile.id]);
    if (tenant?.room_id || tenant?.landlord_id) throw new AdminError(409, 'Tài khoản đang liên kết với một phòng trọ.');
    const { rows: [existing] } = await db.query(`SELECT r.chi_tiet FROM public.dang_ky r
      JOIN rental_private.contract_identity_share s ON s.request_id=r.ma_dk AND s.tenant_id=r.ma_nt AND s.landlord_id=r.ma_chu_tro
      WHERE r.ma_nt=$1 AND r.ma_chu_tro=$2 AND r.trang_thai='pending' LIMIT 1`, [profile.id, owner.id]);
    if (existing) return { data: { request: existing.chi_tiet, landlordName: owner.name } };
    const request = { id: `join_${randomUUID()}`, tenantId: profile.id, tenantName: profile.name, tenantPhone: profile.phone,
      tenantIdCard: profile.idCard || '', tenantEmail: profile.email, hostCodeInput: code, landlordId: owner.id,
      roomIdRequested: 'Chưa chọn phòng', status: 'pending', createdAt: new Date().toISOString() };
    await db.query(`INSERT INTO public.dang_ky(ma_dk,ma_nt,ma_chu_tro,ngay_hen,trang_thai,chi_tiet)
      VALUES ($1,$2,$3,current_date,'pending',$4)`, [request.id, profile.id, owner.id, request]);
    await db.query('INSERT INTO rental_private.contract_identity_share VALUES ($1,$2,$3)', [request.id, profile.id, owner.id]);
    return { data: { request, landlordName: owner.name } };
  }));

  router.post('/contract-identity', route(async (req, _res, db) => {
    const { profile } = await requireSession(req, db);
    if (!['tenant', 'landlord'].includes(profile.role)) throw new AdminError(403, 'Hồ sơ này chỉ dùng cho hai bên thuê trọ.');
    const patch = req.body ?? {};
    const keys = profile.role === 'tenant' ? ['birth','idDate','idPlace','address','occupation'] : ['birth','idDate','idPlace','address'];
    if (keys.some((key) => typeof patch[key] !== 'string' || patch[key].length > 250)
      || ['birth','idDate'].some((key) => patch[key] !== '' && !validContractDate(patch[key]))) {
      throw new AdminError(400, 'Kiểm tra thông tin hồ sơ dùng cho hợp đồng.');
    }
    const data = Object.fromEntries(keys.map((key) => [key, patch[key].trim()]));
    await db.query(`INSERT INTO rental_private.contract_identity(profile_id,data) VALUES($1,$2)
      ON CONFLICT(profile_id) DO UPDATE SET data=excluded.data`, [profile.id, data]);
    return { data };
  }));

  router.post('/contracts/:action', route(async (req, _res, db) => {
    const { profile } = await requireSession(req, db);
    const { action } = req.params;
    const input = req.body ?? {};
    const id = input.id;
    if (typeof id !== 'string' || !/^[\w-]{1,50}$/.test(id)) throw new AdminError(400, 'Mã hợp đồng không hợp lệ.');
    const { rows: [previous] } = await db.query(`${contractFields} WHERE h.ma_hd = $1 FOR UPDATE OF h`, [id]);
    const owns = profile.role === 'landlord' && previous?.owner_id === profile.id;
    if (action === 'prepay') {
      if (!previous || previous.trang_thai !== 'active' || !(owns || (profile.role === 'tenant' && previous.ma_nguoi_thue === profile.id))) {
        throw new AdminError(403, 'Bạn không có quyền cập nhật hợp đồng này.');
      }
      const { rows: [invoice] } = await db.query(`SELECT chi_tiet FROM public.hoa_don
        WHERE ma_hdon=$1 AND ma_hd=$2 AND trang_thai IN ('paid','verified_by_host')`, [input.invoiceId, id]);
      if (!invoice) throw new AdminError(409, 'Chưa tìm thấy hóa đơn trả trước của hợp đồng này.');
      const months = invoice.chi_tiet?.prepaidMonthsPaidCount;
      if (!Number.isInteger(months) || months < 1 || months > 24) throw new AdminError(400, 'Số tháng trả trước không hợp lệ.');
      const contract = contractJson(previous);
      const applied = Array.isArray(previous.chi_tiet?.prepaidInvoiceIds) ? previous.chi_tiet.prepaidInvoiceIds : [];
      if (applied.includes(input.invoiceId)) return { data: contract };
      const updated = { ...contract, prepaidMonthsRemaining: Number(contract.prepaidMonthsRemaining || 0) + months - 1,
        prepaidInvoiceIds: [...applied, input.invoiceId],
        prepaidUntil: new Date(Date.now() + months * 30 * 86400000).toISOString().slice(0, 10) };
      await db.query('UPDATE public.hop_dong_thue SET chi_tiet = $2 WHERE ma_hd = $1', [id, updated]);
      return { data: updated };
    }
    if (profile.role !== 'landlord' || (previous && !owns) || (!previous && action !== 'draft')) {
      throw new AdminError(403, 'Bạn không có quyền cập nhật hợp đồng này.');
    }
    if (action === 'delete' || action === 'terminate') {
      if (action === 'delete') await db.query('DELETE FROM public.hop_dong_thue WHERE ma_hd = $1', [id]);
      else await db.query("UPDATE public.hop_dong_thue SET trang_thai = 'terminated' WHERE ma_hd = $1", [id]);
      return { data: null };
    }
    if (!['draft', 'confirm'].includes(action)) throw new AdminError(404, 'Thao tác hợp đồng không tồn tại.');
    if (previous && previous.trang_thai !== 'pending') throw new AdminError(409, 'Hợp đồng đã xác nhận hoặc kết thúc.');
    const tenantId = previous?.ma_nguoi_thue ?? input.tenantId;
    if (action === 'draft' && input.requestId) {
      if (previous?.chi_tiet?.requestId === input.requestId) return { data: contractJson(previous) };
      if (previous) throw new AdminError(409, 'Mã hợp đồng đã được sử dụng.');
      const { rows: [request] } = await db.query(`SELECT chi_tiet FROM public.dang_ky WHERE ma_dk = $1 AND ma_nt = $2
        AND (ma_chu_tro = $3 OR (ma_chu_tro IS NULL AND chi_tiet->>'landlordId' = $3)) AND trang_thai = 'pending' FOR UPDATE`, [input.requestId, tenantId, profile.id]);
      const { rows: [person] } = await db.query("SELECT name, phone, room_id, landlord_id FROM public.profiles WHERE id = $1 AND role = 'tenant' AND status = 'active' FOR UPDATE", [tenantId]);
      if (!request || !person || (person.room_id && person.room_id !== input.roomId)
        || (person.landlord_id && person.landlord_id !== profile.id)) throw new AdminError(409, 'Yêu cầu hoặc hồ sơ khách thuê không còn hợp lệ.');
      const { rows: [existingRoom] } = await db.query('SELECT * FROM public.phong WHERE ma_phong = $1 AND ma_chu_tro = $2 FOR UPDATE', [input.roomId, profile.id]);
      const newRoom = input.newRoom;
      if (!existingRoom && (!newRoom || typeof newRoom.roomNumber !== 'string' || !newRoom.roomNumber.trim() || newRoom.roomNumber.length > 50
        || !/^room_\d+$/.test(input.roomId))) throw new AdminError(409, 'Hãy chọn một phòng thuộc dãy trọ của bạn.');
      if (existingRoom && existingRoom.trang_thai !== 'available'
        && existingRoom.chi_tiet?.currentTenantId !== tenantId) throw new AdminError(409, 'Phòng này hiện không còn trống.');
      const occupied = { ...existingRoom?.chi_tiet, landlordId: profile.id, currentTenantId: tenantId,
        currentTenantName: person.name, currentTenantPhone: person.phone, status: 'occupied' };
      if (existingRoom) await db.query("UPDATE public.phong SET trang_thai='occupied', chi_tiet=$2 WHERE ma_phong=$1", [input.roomId, occupied]);
      else await db.query(`INSERT INTO public.phong(ma_phong,ma_chu_tro,ma_khu,so_phong,dien_tich,gia_thue,trang_thai,chi_tiet)
        VALUES ($1,$2,(SELECT ma_khu FROM public.khu_tro WHERE ma_khu=$3 AND ma_chu_tro=$2),$4,25,$5,'occupied',$6)`,
        [input.roomId, profile.id, `khu_${profile.id}`, newRoom.roomNumber.trim(), input.monthlyRent,
          { ...occupied, id: input.roomId, roomNumber: newRoom.roomNumber.trim(), floor: 1, areaM2: 25, amenities: [], electricityMeterStart: 0, waterMeterStart: 0, securityStatus: 'secure' }]);
      await db.query('UPDATE public.profiles SET room_id=$2, landlord_id=$3 WHERE id=$1', [tenantId, input.roomId, profile.id]);
      await db.query('UPDATE public.nguoi_thue SET ma_phong=$2, ma_chu_tro=$3 WHERE ma_nt=$1', [tenantId, input.roomId, profile.id]);
      await db.query("UPDATE public.dang_ky SET ma_phong=$2,trang_thai='accepted',chi_tiet=$3 WHERE ma_dk=$1",
        [input.requestId, input.roomId, { ...request.chi_tiet, status: 'accepted', roomIdRequested: input.roomId }]);
    }
    const { rows: [room] } = await db.query(`SELECT ma_phong, ma_khu, so_phong, dien_tich, chi_tiet
      FROM public.phong WHERE ma_phong = $1 AND ma_chu_tro = $2 FOR UPDATE`, [previous?.ma_phong ?? input.roomId, profile.id]);
    const { rows: [tenant] } = await db.query("SELECT id, name, phone, id_card FROM public.profiles WHERE id = $1 AND role = 'tenant'", [tenantId]);
    if (!room || !tenant || room.chi_tiet?.currentTenantId !== tenant.id) throw new AdminError(409, 'Phòng chưa được gán cho khách thuê này.');
    if (!previous && (await db.query("SELECT 1 FROM public.hop_dong_thue WHERE ma_phong = $1 AND trang_thai IN ('pending','active')", [room.ma_phong])).rowCount) {
      throw new AdminError(409, 'Phòng đã có hợp đồng đang xử lý.');
    }
    const { startDate, endDate, monthlyRent, depositAmount } = input;
    const validAmount = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 9999999999999;
    if (!validContractDate(startDate) || !validContractDate(endDate) || endDate <= startDate || !validAmount(monthlyRent) || !validAmount(depositAmount)) {
      throw new AdminError(400, 'Kiểm tra giá thuê, tiền cọc và thời hạn thuê.');
    }
    const status = action === 'confirm' ? 'active' : 'pending';
    const contract = { id, contractCode: previous?.chi_tiet?.contractCode || `HĐ-${startDate.slice(0, 4)}/${room.so_phong}/${id.slice(-6)}`,
      tenantId, tenantName: tenant.name, tenantPhone: tenant.phone, tenantIdCard: tenant.id_card || '',
      landlordId: profile.id, landlordName: profile.name, roomId: room.ma_phong, roomNumber: room.so_phong,
      startDate, endDate, monthlyRent, depositAmount, signedAt: '', prepaidMonthsRemaining: 0, terms: [], status,
    };
    if (input.requestId) Object.assign(contract, { requestId: input.requestId });
    if (action === 'confirm') {
      const { agreementDetails, signedAt } = input;
      const { rows: [identity] } = await db.query('SELECT data FROM rental_private.contract_identity WHERE profile_id=$1', [profile.id]);
      const own = identity?.data ?? {};
      if (![own.birth, own.idDate].every(validContractDate) || !own.idPlace?.trim() || !own.address?.trim()) {
        throw new AdminError(400, 'Hoàn tất hồ sơ chủ trọ trong Cài đặt hồ sơ trước khi xác nhận.');
      }
      const { rows: [guest] } = await db.query(`SELECT identity.data FROM rental_private.contract_identity_share share
        JOIN rental_private.contract_identity identity ON identity.profile_id=share.tenant_id
        WHERE share.request_id=$1 AND share.tenant_id=$2 AND share.landlord_id=$3`, [previous?.chi_tiet?.requestId, tenantId, profile.id]);
      const guestFields = { tenantBirth: 'birth', tenantIdDate: 'idDate', tenantIdPlace: 'idPlace', tenantAddress: 'address', occupation: 'occupation' };
      const savedGuest = Object.fromEntries(Object.entries(guestFields).flatMap(([field, key]) =>
        guest?.data?.[key]?.trim() ? [[field, guest.data[key]]] : []));
      const details = { ...agreementDetails, ...savedGuest, landlordBirth: own.birth, landlordIdDate: own.idDate,
        landlordIdPlace: own.idPlace, landlordAddress: own.address };
      const required = ['landlordBirth','landlordIdDate','landlordIdPlace','landlordAddress','tenantBirth','tenantIdDate','tenantIdPlace','tenantAddress',
        'roomType','capacity','occupants','paymentStart','paymentEnd','effectiveDate','handoverDate','electricity','water','condition'];
      const allowed = new Set([...required, 'occupation','companionName','companionId','companionRelation','companionName2','companionId2','companionRelation2','companionName3','companionId3','companionRelation3','parking','grace','lateInterest','notice','rules','notes',
        ...Array.from({ length: 8 }, (_, n) => [`quantity${n}`, `condition${n}`]).flat()]);
      if (!details || typeof details !== 'object' || Array.isArray(details) || required.some((key) => !details[key]?.trim?.())
        || Object.entries(details).some(([key, value]) => !allowed.has(key) || typeof value !== 'string' || value.length > 500)
        || ![signedAt, details.landlordBirth, details.landlordIdDate, details.tenantBirth, details.tenantIdDate, details.effectiveDate, details.handoverDate].every(validContractDate)
        || !tenant.id_card || !profile.idCard || !tenant.phone || !profile.phone) {
        throw new AdminError(400, 'Bổ sung đầy đủ CCCD, số điện thoại và các mục bắt buộc của hợp đồng.');
      }
      const nonnegative = (key: string) => /^\d+(\.\d+)?$/.test(details[key]) && Number.isFinite(Number(details[key]));
      const integer = (key: string) => /^\d+$/.test(details[key]);
      if (!['capacity','occupants','paymentStart','paymentEnd'].every(integer) || Number(details.occupants) < 1
        || Number(details.occupants) > Number(details.capacity) || Number(details.paymentStart) < 1 || Number(details.paymentEnd) > 31
        || Number(details.paymentStart) > Number(details.paymentEnd) || !['electricity','water'].every(nonnegative)
        || (details.parking && !integer('parking'))) throw new AdminError(400, 'Kiểm tra số người, kỳ thanh toán và chỉ số bàn giao.');
      const { rows: [source] } = await db.query(`SELECT cfg.data, coalesce(k.dia_chi, p.house_address) AS address
        FROM public.profiles p LEFT JOIN public.cai_dat_he_thong cfg ON cfg.id = p.id
        LEFT JOIN public.khu_tro k ON k.ma_khu = $2 AND k.ma_chu_tro = p.id WHERE p.id = $1`, [profile.id, room.ma_khu || `khu_${profile.id}`]);
      const cfg = source?.data ?? {};
      const rateKeys = ['houseAddress','electricityRate','waterRate','internetFee','garbageFee','serviceFee','accountNumber','accountName','bankName'];
      const agreementRates = Object.fromEntries(rateKeys.map((key) => [key, cfg[key]]));
      agreementRates.houseAddress = source?.address || cfg.houseAddress;
      if (!agreementRates.houseAddress || !['electricityRate','waterRate'].every((key) => validAmount(agreementRates[key]))) {
        throw new AdminError(400, 'Cập nhật địa chỉ dãy trọ và đơn giá điện nước trước khi xác nhận.');
      }
      Object.assign(contract, { signedAt, agreementRates, agreementDetails: details, agreementProperty: {
        areaM2: Number(room.dien_tich), amenities: Array.isArray(room.chi_tiet?.amenities) ? room.chi_tiet.amenities : [],
        landlordPhone: profile.phone, landlordIdCard: profile.idCard,
      } });
    }
    const saved = await db.query(`INSERT INTO public.hop_dong_thue (ma_hd,ma_phong,ma_nguoi_thue,ma_chu_tro,ngay_bat_dau,ngay_ket_thuc,tien_coc,tien_thue_thang,trang_thai,chi_tiet)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (ma_hd) DO UPDATE SET
      ngay_bat_dau=excluded.ngay_bat_dau,ngay_ket_thuc=excluded.ngay_ket_thuc,tien_coc=excluded.tien_coc,
      tien_thue_thang=excluded.tien_thue_thang,trang_thai=excluded.trang_thai,chi_tiet=excluded.chi_tiet
      WHERE $11::boolean AND public.hop_dong_thue.ma_chu_tro = excluded.ma_chu_tro AND public.hop_dong_thue.trang_thai = 'pending'`,
      [id, room.ma_phong, tenantId, profile.id, startDate, endDate, depositAmount, monthlyRent, status, contract, Boolean(previous)]);
    if (!saved.rowCount) throw new AdminError(409, 'Hợp đồng đã được cập nhật. Hãy tải lại trang.');
    return { data: contract };
  }));

  router.post('/login', route(async (req, res, db) => {
    const email = emailIdentifier(req.body?.email);
    const password = req.body?.password;
    if (!validPassword(password)) throw new AdminError(400, 'Nhập mật khẩu hợp lệ.');
    await db.query('SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended($1, 725931004))', [email]);
    const key = digest(email);
    await db.query("DELETE FROM rental_private.login_attempts WHERE window_start < now() - interval '10 minutes' AND email_hash IN (SELECT email_hash FROM rental_private.login_attempts WHERE window_start < now() - interval '10 minutes' LIMIT 40)");
    const { rowCount } = await db.query(`
      INSERT INTO rental_private.login_attempts AS previous (email_hash, attempts, window_start) VALUES ($1, 1, now())
      ON CONFLICT (email_hash) DO UPDATE SET
        attempts = CASE WHEN previous.window_start <= now() - interval '5 minutes' THEN 1 ELSE previous.attempts + 1 END,
        window_start = CASE WHEN previous.window_start <= now() - interval '5 minutes' THEN now() ELSE previous.window_start END
      WHERE previous.attempts < 8 OR previous.window_start <= now() - interval '5 minutes'`, [key]);
    if (!rowCount) throw new AdminError(429, 'Đã thử đăng nhập quá nhiều lần. Hãy thử lại sau vài phút.');
    const id = await credentialsForLogin(db, email, password);
    if (!id) return { data: null };
    const { rows: [profile] } = await db.query(`${profileSql} WHERE c.profile_id = $1`, [id]);
    if (!profile) return { data: null };
    await db.query('DELETE FROM rental_private.login_attempts WHERE email_hash = $1', [key]);
    if (profile.status !== 'active') return { data: { status: profile.status } };
    await db.query('DELETE FROM rental_private.web_sessions WHERE token_hash = $1', [sessionHash(req)]);
    return { data: profile, afterCommit: await createSession(db, id, res) };
  }));

  router.post('/register', route(async (req, res, db) => {
    const { role, password } = req.body ?? {};
    const email = emailIdentifier(req.body?.email);
    const text = (key: string) => typeof req.body?.[key] === 'string' ? req.body[key].trim() : '';
    const name = text('name'), phone = text('phone'), houseName = text('houseName'), address = text('houseAddress');
    if (!validNewPassword(password)) throw new AdminError(400, `Mật khẩu cần ${passwordLengthLabel}.`);
    if (name.length < 2 || name.length > 100 ||
      !/^\d{10}$/.test(phone) || (role !== 'tenant' && role !== 'landlord') ||
      (role === 'landlord' && (houseName.length < 2 || houseName.length > 150 || address.length > 400))) {
      throw new AdminError(400, 'Kiểm tra thông tin đăng ký.');
    }
    await db.query('SELECT pg_catalog.pg_advisory_xact_lock(725931004)');
    const { rows: [reserved] } = await db.query(`SELECT EXISTS (
      SELECT 1 FROM public.profiles WHERE lower(email) = $1
      UNION ALL SELECT 1 FROM auth.users WHERE lower(email) = $1
      UNION ALL SELECT 1 FROM rental_private.web_credentials WHERE email = $1
    ) AS taken`, [email]);
    if (reserved.taken) throw new AdminError(409, 'Email đã có tài khoản. Hãy đăng nhập hoặc liên hệ quản trị viên.');
    const id = randomUUID();
    const status = role === 'landlord' ? 'pending_approval' : 'active';
    await db.query(`INSERT INTO public.profiles(id,name,email,phone,role,status,house_name,house_address)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [id, name, email, phone, role, status, houseName || null, address || null]);
    await addCredentials(db, id, email, password);
    if (role === 'landlord') {
      await db.query(`INSERT INTO rental_private.applications(auth_id,name,phone,email,house_name,address)
        VALUES ($1,$2,$3,$4,$5,$6)`, [id,name,phone,email,houseName,address]);
      await db.query(`INSERT INTO rental_private.alerts(recipient,kind,text_body)
        SELECT p.id, 'application', 'Có hồ sơ chủ trọ mới: ' || $1 FROM public.profiles p
        JOIN rental_private.web_credentials c ON c.profile_id = p.id WHERE p.role = 'admin' AND p.status = 'active'`, [name]);
      return { data: { status } };
    }
    await db.query(`INSERT INTO public.nguoi_thue(ma_nt,ho_ten,sdt,email,trang_thai)
      VALUES ($1,$2,$3,$4,'active')`, [id,name,phone,email]);
    const { rows: [profile] } = await db.query(`${profileSql} WHERE c.profile_id = $1`, [id]);
    await db.query('DELETE FROM rental_private.web_sessions WHERE token_hash = $1', [sessionHash(req)]);
    return { data: { status, profile }, afterCommit: await createSession(db, id, res) };
  }));

  router.get('/session', route(async (req, _res, db) => {
    if (!sessionHash(req)) return { data: null };
    try { return { data: (await requireSession(req, db)).profile }; }
    catch (error) { if (error instanceof AdminError && error.status === 401) return { data: null }; throw error; }
  }));

  router.post('/logout', route(async (req, res, db) => {
    const hash = sessionHash(req);
    if (hash) await db.query('DELETE FROM rental_private.web_sessions WHERE token_hash = $1', [hash]);
    return { data: null, afterCommit: () => res.clearCookie(cookieName, cookieOptions()) };
  }));

  router.post('/password-recovery', route(async (req, res, db) => {
    const email = emailIdentifier(req.body?.email);
    const { idCard, newPassword, confirmPassword } = req.body ?? {};
    if (typeof idCard !== 'string' || !/^\d{10,13}$/.test(idCard.trim())) throw new AdminError(400, 'Nhập đúng định dạng số CCCD.');
    if (!validNewPassword(newPassword)) throw new AdminError(400, `Mật khẩu mới cần ${passwordLengthLabel}.`);
    if (newPassword !== confirmPassword) throw new AdminError(400, 'Hai mật khẩu chưa khớp.');
    const { rows: [protection] } = await db.query(`SELECT EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid='public.profiles'::regclass
        AND tgname='protect_recovery_id_card' AND tgenabled IN ('O','A')
    ) AS ready`);
    if (!protection.ready) throw new AdminError(503, 'Tính năng đặt lại mật khẩu chưa được kích hoạt.');

    await db.query('SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended($1, 725931004))', [email]);
    const key = digest(`password-recovery:${email}`);
    await db.query("DELETE FROM rental_private.login_attempts WHERE email_hash IN (SELECT email_hash FROM rental_private.login_attempts WHERE window_start < now() - interval '20 minutes' LIMIT 40)");
    const attempt = await db.query(`INSERT INTO rental_private.login_attempts AS previous(email_hash, attempts, window_start)
      VALUES ($1, 1, now()) ON CONFLICT (email_hash) DO UPDATE SET
        attempts = CASE WHEN previous.window_start <= now() - interval '15 minutes' THEN 1 ELSE previous.attempts + 1 END,
        window_start = CASE WHEN previous.window_start <= now() - interval '15 minutes' THEN now() ELSE previous.window_start END
      WHERE previous.attempts < 5 OR previous.window_start <= now() - interval '15 minutes'`, [key]);
    if (!attempt.rowCount) throw new AdminError(429, 'Đã thử quá nhiều lần. Hãy thử lại sau 15 phút.');

    const { rows: profiles } = await db.query(`SELECT p.id FROM public.profiles p
      LEFT JOIN rental_private.web_credentials c ON c.profile_id=p.id
      WHERE coalesce(c.email,lower(btrim(p.email)))=$1 AND p.status='active'
        AND btrim(p.id_card)=$2
        AND (c.profile_id IS NOT NULL OR (NOT EXISTS (
          SELECT 1 FROM rental_private.web_credentials other WHERE other.email=$1
        ) AND NOT EXISTS (
          SELECT 1 FROM auth.users u WHERE lower(u.email)=$1 AND u.id::text<>p.id
            AND NOT EXISTS (SELECT 1 FROM rental_private.accounts a WHERE a.auth_id=u.id AND a.profile_id=p.id)
        )))
      LIMIT 2 FOR UPDATE OF p`, [email, idCard.trim()]);
    if (profiles.length !== 1) return { data: false };
    const profileId = profiles[0].id;
    const { rows: [identity] } = await db.query('SELECT to_jsonb(i) AS record FROM rental_private.contract_identity i WHERE profile_id = $1', [profileId]);
    if (identity?.record.has_identity_photos || identity?.record.id_card_exported) return { data: false };
    const salt = randomBytes(16).toString('hex');
    const hash = (await hashPassword(newPassword, salt, 64) as Buffer).toString('hex');
    await db.query(`INSERT INTO rental_private.web_credentials(profile_id,email,salt,password_hash) VALUES($1,$2,$3,$4)
      ON CONFLICT(profile_id) DO UPDATE SET salt=excluded.salt,password_hash=excluded.password_hash`, [profileId, email, salt, hash]);
    await db.query('DELETE FROM rental_private.web_sessions WHERE profile_id = $1', [profileId]);
    return { data: true, afterCommit: () => res.clearCookie(cookieName, cookieOptions()) };
  }));

  router.post('/password', route(async (req, res, db) => {
    const { profile } = await requireSession(req, db);
    const { oldPassword, newPassword } = req.body;
    if (!validNewPassword(newPassword)) throw new AdminError(400, `Mật khẩu mới cần ${passwordLengthLabel}.`);
    if (!validPassword(oldPassword) || oldPassword === newPassword) {
      throw new AdminError(400, 'Nhập mật khẩu hiện tại và chọn mật khẩu mới khác mật khẩu hiện tại.');
    }
    const { rows: [value] } = await db.query('SELECT salt, password_hash FROM rental_private.web_credentials WHERE profile_id = $1 FOR UPDATE', [profile.id]);
    if (!value || !(await matches(oldPassword, value.salt, value.password_hash))) throw new AdminError(400, 'Mật khẩu hiện tại không đúng.');
    const salt = randomBytes(16).toString('hex');
    const hash = (await hashPassword(newPassword, salt, 64) as Buffer).toString('hex');
    await db.query('UPDATE rental_private.web_credentials SET salt = $1, password_hash = $2 WHERE profile_id = $3', [salt, hash, profile.id]);
    await db.query('DELETE FROM rental_private.web_sessions WHERE profile_id = $1', [profile.id]);
    return { data: null, afterCommit: await createSession(db, profile.id, res) };
  }));

  router.post('/profile', route(async (req, _res, db) => {
    const { profile } = await requireSession(req, db);
    const { name, phone, idCard, avatar, age, houseName, houseAddress } = req.body ?? {};
    const field = (value: unknown, max: number) => value === undefined || (typeof value === 'string' && value.length <= max);
    if (!field(name, 100) || !field(phone, 20) || !field(idCard, 30) || !field(avatar, 250000) ||
      !field(houseName, 150) || !field(houseAddress, 400) ||
      (age !== undefined && (!Number.isInteger(age) || age < 1 || age > 130))) throw new AdminError(400, 'Thông tin hồ sơ không hợp lệ.');
    await db.query(`UPDATE public.profiles SET name=coalesce($2,name), phone=coalesce($3,phone),
      id_card=coalesce($4,id_card), avatar=coalesce($5,avatar), age=coalesce($6,age),
      house_name=coalesce($7,house_name), house_address=coalesce($8,house_address), updated_at=now()
      WHERE id=$1`, [profile.id, name, phone, idCard, avatar, age,
      profile.role === 'landlord' ? houseName : null, profile.role === 'landlord' ? houseAddress : null]);
    const roles = { admin: ['quan_tri_vien', 'ma_qtv'], landlord: ['chu_tro', 'ma_chu_tro'], tenant: ['nguoi_thue', 'ma_nt'] } as const;
    const [table, key] = roles[profile.role as keyof typeof roles];
    await db.query(`UPDATE public.${table} SET ho_ten=coalesce($2,ho_ten), sdt=coalesce($3,sdt),
      cccd=coalesce($4,cccd), avatar=coalesce($5,avatar) WHERE ${key}=$1`, [profile.id, name, phone, idCard, avatar]);
    if (profile.role === 'landlord' && (houseName !== undefined || houseAddress !== undefined)) {
      await db.query('UPDATE public.khu_tro SET ten_khu=coalesce($2,ten_khu), dia_chi=coalesce($3,dia_chi) WHERE ma_khu=$1 AND ma_chu_tro=$4',
        [`khu_${profile.id}`, houseName, houseAddress, profile.id]);
    }
    const { rows: [updated] } = await db.query(`${profileSql} WHERE c.profile_id=$1`, [profile.id]);
    return { data: updated };
  }));

  router.post('/rpc/:name', route(async (req, _res, db) => {
    const { hash, profile } = await requireSession(req, db);
    const name = String(req.params.name);
    const keys = procedures.get(name);
    if (!keys) throw new AdminError(404, 'Không tìm thấy thao tác quản trị.');
    if ((name.startsWith('rental_admin_') || name === 'rental_landlord_requests') && profile.role !== 'admin') {
      throw new AdminError(403, 'Thao tác này chỉ dành cho quản trị viên.');
    }
    const args = keys.map((key) => req.body?.[key] ?? (
      key === 'confirm_all' || key === 'mark_read' ? false : key === 'action' ? 'list' : key === 'message' ? '' : null
    ));
    const params = keys.map((_, index) => '$' + (index + 1));
    await db.query("SELECT set_config('wldt.web_session', $1, true)", [hash]);
    const { rows: [result] } = await db.query(`SELECT public.${name}(${params.join(', ')}) AS data`, args);
    if (['rental_admin_remove', 'rental_admin_account_status', 'rental_landlord_requests'].includes(name)
      && (name !== 'rental_landlord_requests' || args[0] !== null)) {
      const { rows: [log] } = await db.query("SELECT to_regclass('rental_private.admin_activity') IS NOT NULL AS ready");
      if (log.ready) {
        const action = name === 'rental_landlord_requests' ? (args[1] ? 'approve' : 'reject')
          : name === 'rental_admin_remove' ? (args[1] ? 'delete_all' : 'delete') : args[1] === 'locked' ? 'lock' : 'unlock';
        await db.query('INSERT INTO rental_private.admin_activity(actor_id,action,target) VALUES ($1,$2,$3)', [profile.id, action, args[0]]);
      }
    }
    return { data: result.data };
  }));
  return router;
}
