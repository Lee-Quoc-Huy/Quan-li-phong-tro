import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { compare as bcryptCompare } from 'bcryptjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { Pool } from 'pg';
import type { PoolClient } from 'pg';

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
    'SELECT profile_id, salt, password_hash FROM rental_private.web_credentials WHERE email = $1', [email]);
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
  const router = Router();
  const pool = adminPool();
  pool?.on('error', (error) => console.error('Admin database connection closed:', (error as { code?: string }).code));

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'GET' && req.path === '/session' && !sessionHash(req)) {
      res.json({ data: null });
      return;
    }
    if (req.method !== 'GET' && (!req.is('application/json') || req.get('X-WLDT-Account') !== '1')) {
      res.status(403).json({ message: 'Yêu cầu quản trị không hợp lệ.' });
      return;
    }
    next();
  });

  function route(action: (req: Request, res: Response, db: PoolClient) => Promise<{ data: unknown; afterCommit?: () => void }>) {
    return async (req: Request, res: Response) => {
      if (!pool) { res.status(503).json({ message: 'Chưa cấu hình ADMIN_DATABASE_URL trên máy chủ.' }); return; }
      let db: PoolClient | undefined;
      try {
        db = await pool.connect();
        await db.query('BEGIN');
        await db.query("SET LOCAL statement_timeout = '15s'");
        const result = await action(req, res, db);
        await db.query('COMMIT');
        result.afterCommit?.();
        res.json({ data: result.data });
      } catch (error) {
        await db?.query('ROLLBACK').catch(() => {});
        if (error instanceof AdminError) { res.status(error.status).json({ message: error.message }); return; }
        const problem = error as { code?: string; message?: string };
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

  router.post('/login', route(async (req, res, db) => {
    const email = emailIdentifier(req.body?.email);
    const password = req.body?.password;
    if (!validPassword(password)) throw new AdminError(400, 'Nhập mật khẩu hợp lệ.');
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
    if (!validPassword(password) || password.length < 8 || name.length < 2 || name.length > 100 ||
      !/^\d{10}$/.test(phone) || (role !== 'tenant' && role !== 'landlord') ||
      (role === 'landlord' && (houseName.length < 2 || houseName.length > 150 || address.length > 400))) {
      throw new AdminError(400, 'Kiểm tra thông tin đăng ký và dùng mật khẩu ít nhất 8 ký tự.');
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

  router.post('/password', route(async (req, res, db) => {
    const { profile } = await requireSession(req, db);
    const { oldPassword, newPassword } = req.body;
    if (!validPassword(oldPassword) || !validPassword(newPassword) || newPassword.length < 12 || oldPassword === newPassword) {
      throw new AdminError(400, 'Mật khẩu mới phải khác mật khẩu cũ và có ít nhất 12 ký tự.');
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
    return { data: result.data };
  }));
  return router;
}
