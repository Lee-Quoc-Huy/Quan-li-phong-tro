import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  User,
  UserRole,
  Room,
  Contract,
  Invoice,
  IssueTicket,
  AppNotification,
  LandlordSettings,
  RealtimeTelemetry,
  JoinRequest,
  SystemLicense,
  ComplaintReport,
  SecurityEventLog,
} from '../types';
import { verifyPassword, hashPassword } from './security';
import { getRoomPhotoUrls } from './roomPhotos';
import { DEFAULT_FEATURE_FLAGS } from '../mockData';

const env = ((import.meta as any).env || {}) as Record<string, string | undefined>;
const supabaseUrl = (env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      supabaseUrl.startsWith('http') &&
      !supabaseUrl.includes('your-project')
  );
};

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

export interface SupabaseAuthResult {
  success: boolean;
  message: string;
  user?: User;
  fromSupabase: boolean;
}

const toIsoDate = (value?: string): string => {
  if (!value) return new Date().toISOString().split('T')[0];
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return new Date().toISOString().split('T')[0];
};

const isValidLandlordId = (id?: string): id is string => {
  return Boolean(id && id !== 'main' && id !== 'global' && id !== 'default_host');
};

const missingTablesCache = new Set<string>();

export const getMissingSupabaseTables = (): string[] => Array.from(missingTablesCache);

const isMissingTableError = (err: { code?: string; message?: string } | null | undefined): boolean => {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    (msg.includes('schema cache') && msg.includes('table')) ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
};

const isMissingColumnError = (err: { code?: string; message?: string } | null | undefined): boolean => {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    msg.includes('could not find the') ||
    (msg.includes('column') && msg.includes('does not exist'))
  );
};

const handleSupabaseError = (
  tableName: string,
  actionLabel: string,
  err: { code?: string; message?: string } | null | undefined
): void => {
  if (!err) return;
  if (isMissingTableError(err)) {
    if (!missingTablesCache.has(tableName)) {
      missingTablesCache.add(tableName);
      console.info(
        `[Supabase] Bảng '${tableName}' chưa có trong schema cache (đang dùng bộ nhớ cục bộ). Hãy chạy /sql/supabase_schema.sql trên Supabase SQL Editor.`
      );
    }
    return;
  }
  console.error(`${actionLabel}:`, err.message);
};

async function upsertWithColumnFallback(
  tableName: string,
  primaryPayload: Record<string, any> | Record<string, any>[],
  fallbackPayload: Record<string, any> | Record<string, any>[] | null,
  onConflict: string,
  actionLabel: string
): Promise<boolean> {
  if (!supabase || missingTablesCache.has(tableName)) return false;
  const { error } = await supabase.from(tableName).upsert(primaryPayload, { onConflict });
  if (!error) return true;

  if (fallbackPayload && isMissingColumnError(error)) {
    const { error: fbError } = await supabase.from(tableName).upsert(fallbackPayload, { onConflict });
    if (!fbError) return true;
    handleSupabaseError(tableName, actionLabel, fbError);
    return false;
  }

  handleSupabaseError(tableName, actionLabel, error);
  return false;
}

/**
 * Tra cứu và đối chiếu tài khoản & Role trực tiếp trên các bảng ERD của Supabase:
 * - QUAN_TRI_VIEN (Admin)
 * - CHU_TRO (Landlord)
 * - NGUOI_THUE (Tenant)
 * - PROFILES (Bảng tổng hợp tương thích)
 */
export async function verifyUserWithSupabase(
  identifier: string,
  enteredPassword?: string,
  requiredRole?: UserRole
): Promise<SupabaseAuthResult | null> {
  if (!supabase) {
    return null;
  }

  const cleanId = identifier.trim().toLowerCase();
  const cleanPhone = identifier.trim().replace(/\s+/g, '');

  try {
    // 1. Thử tìm trên bảng QUAN_TRI_VIEN
    if (!requiredRole || requiredRole === 'admin') {
      const { data: qtvList } = await supabase
        .from('quan_tri_vien')
        .select('*')
        .or(`email.ilike.${cleanId},sdt.eq.${cleanPhone},cccd.eq.${cleanId}`)
        .limit(1);

      if (qtvList && qtvList.length > 0) {
        return await mapAndValidateUser(qtvList[0], 'admin', enteredPassword);
      }
    }

    // 2. Thử tìm trên bảng CHU_TRO
    if (!requiredRole || requiredRole === 'landlord') {
      const { data: chuTroList } = await supabase
        .from('chu_tro')
        .select('*')
        .or(`email.ilike.${cleanId},sdt.eq.${cleanPhone},cccd.eq.${cleanId},host_code.ilike.${cleanId}`)
        .limit(1);

      if (chuTroList && chuTroList.length > 0) {
        const record = chuTroList[0];
        // Enrich with khu_tro if available
        const { data: khuData } = await supabase
          .from('khu_tro')
          .select('*')
          .eq('ma_chu_tro', record.ma_chu_tro)
          .limit(1);
        const enriched = khuData && khuData.length > 0
          ? { ...record, ten_khu: khuData[0].ten_khu, dia_chi: khuData[0].dia_chi || record.dia_chi }
          : record;
        return await mapAndValidateUser(enriched, 'landlord', enteredPassword);
      }
    }

    // 3. Thử tìm trên bảng NGUOI_THUE
    if (!requiredRole || requiredRole === 'tenant') {
      const { data: nguoiThueList } = await supabase
        .from('nguoi_thue')
        .select('*')
        .or(`email.ilike.${cleanId},sdt.eq.${cleanPhone},cccd.eq.${cleanId}`)
        .limit(1);

      if (nguoiThueList && nguoiThueList.length > 0) {
        return await mapAndValidateUser(nguoiThueList[0], 'tenant', enteredPassword);
      }
    }

    // 4. Tìm trên bảng PROFILES (bảng tổng hợp fallback)
    const { data: profileList, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .or(`email.ilike.${cleanId},phone.eq.${cleanPhone},id_card.eq.${cleanId},name.ilike.%${cleanId}%,host_code.ilike.${cleanId}`)
      .limit(5);

    if (!profileError && profileList && profileList.length > 0) {
      const matched =
        profileList.find(
          (p) =>
            (p.email && p.email.toLowerCase() === cleanId) ||
            (p.phone && p.phone.replace(/\s+/g, '') === cleanPhone) ||
            (p.id_card && p.id_card === cleanId)
        ) || profileList[0];

      return await mapAndValidateUser(matched, matched.role as UserRole, enteredPassword);
    }

    return {
      success: false,
      message: 'Tài khoản không tìm thấy trên CSDL Supabase!',
      fromSupabase: true,
    };
  } catch (error: any) {
    console.error('Lỗi khi đối chiếu Supabase:', error);
    return null;
  }
}

async function mapAndValidateUser(
  dbRecord: any,
  roleHint: UserRole,
  enteredPassword?: string
): Promise<SupabaseAuthResult> {
  const actualRole: UserRole = (dbRecord.vai_tro || dbRecord.role || roleHint) as UserRole;

  const status = dbRecord.trang_thai || dbRecord.status || 'active';
  if (status === 'locked' || status === 'khoa') {
    return {
      success: false,
      message: 'Tài khoản này đang bị KHÓA trên CSDL Supabase!',
      fromSupabase: true,
    };
  }

  const storedHash = dbRecord.password_hash || dbRecord.passwordHash;
  if (!storedHash || !enteredPassword || !(await verifyPassword(enteredPassword, storedHash))) {
    return {
      success: false,
      message: 'Đăng nhập bằng email Supabase Auth hoặc kiểm tra lại mật khẩu tài khoản cũ.',
      fromSupabase: true,
    };
  }

  const mappedUser: User = {
    id: String(dbRecord.ma_qtv || dbRecord.ma_chu_tro || dbRecord.ma_nt || dbRecord.id),
    name: dbRecord.ho_ten || dbRecord.name || 'Người dùng',
    email: dbRecord.email || '',
    phone: dbRecord.sdt || dbRecord.phone || '',
    role: actualRole,
    avatar: dbRecord.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    age: dbRecord.age || 25,
    idCard: dbRecord.cccd || dbRecord.id_card || dbRecord.idCard || '',
    hometown: dbRecord.dia_chi || dbRecord.hometown || '',
    status: status === 'active' ? 'active' : status === 'pending_approval' ? 'pending_approval' : 'locked',
    joinedAt: dbRecord.ngay_tao || dbRecord.created_at || dbRecord.joined_at || new Date().toISOString(),
    hostCode: dbRecord.host_code || dbRecord.hostCode,
    landlordId: dbRecord.ma_chu_tro || dbRecord.landlord_id || dbRecord.landlordId,
    houseName: dbRecord.ten_khu || dbRecord.house_name || dbRecord.houseName,
    houseAddress: dbRecord.dia_chi || dbRecord.house_address || dbRecord.houseAddress,
    roomId: dbRecord.ma_phong || dbRecord.room_id || dbRecord.roomId,
    licenseTier: dbRecord.license_tier || (actualRole === 'admin' ? 'enterprise' : actualRole === 'landlord' ? 'pro' : 'standard'),
    passwordHash: storedHash || undefined,
  };

  return {
    success: true,
    message: `Đã xác thực và đối chiếu thành công vai trò [${actualRole.toUpperCase()}] từ CSDL Supabase!`,
    user: mappedUser,
    fromSupabase: true,
  };
}

export async function resetPasswordWithEmailAndCccd(
  email: string,
  cccd: string,
  newPasswordPlain: string
): Promise<{ success: boolean; message: string }> {
  if (!supabase) {
    return { success: false, message: 'Chưa kết nối CSDL Supabase! Vui lòng cấu hình biến môi trường VITE_SUPABASE_URL.' };
  }

  const cleanEmail = email.trim().toLowerCase();
  const cleanCccd = cccd.trim().replace(/\s+/g, '');

  if (!cleanEmail || !cleanCccd) {
    return { success: false, message: 'Vui lòng nhập đầy đủ Email và Số CCCD!' };
  }

  if (!newPasswordPlain || newPasswordPlain.trim().length < 6) {
    return { success: false, message: 'Mật khẩu mới phải có ít nhất 6 ký tự!' };
  }

  try {
    const newHash = await hashPassword(newPasswordPlain.trim());
    let found = false;
    let targetRole = '';

    const { data: ntList } = await supabase
      .from('nguoi_thue')
      .select('ma_nt, ho_ten, email, cccd')
      .ilike('email', cleanEmail)
      .eq('cccd', cleanCccd)
      .limit(1);

    if (ntList && ntList.length > 0) {
      found = true;
      targetRole = 'Khách thuê';
      await supabase.from('nguoi_thue').update({ password_hash: newHash }).eq('ma_nt', ntList[0].ma_nt);
    }

    if (!found) {
      const { data: ctList } = await supabase
        .from('chu_tro')
        .select('ma_chu_tro, ho_ten, email, cccd')
        .ilike('email', cleanEmail)
        .eq('cccd', cleanCccd)
        .limit(1);

      if (ctList && ctList.length > 0) {
        found = true;
        targetRole = 'Chủ trọ';
        await supabase.from('chu_tro').update({ password_hash: newHash }).eq('ma_chu_tro', ctList[0].ma_chu_tro);
      }
    }

    if (!found) {
      const { data: qtvList } = await supabase
        .from('quan_tri_vien')
        .select('ma_qtv, ho_ten, email, cccd')
        .ilike('email', cleanEmail)
        .eq('cccd', cleanCccd)
        .limit(1);

      if (qtvList && qtvList.length > 0) {
        found = true;
        targetRole = 'Quản trị viên';
        await supabase.from('quan_tri_vien').update({ password_hash: newHash }).eq('ma_qtv', qtvList[0].ma_qtv);
      }
    }

    if (!found) {
      const { data: pList } = await supabase
        .from('profiles')
        .select('id, name, email, id_card, role')
        .ilike('email', cleanEmail)
        .eq('id_card', cleanCccd)
        .limit(1);

      if (pList && pList.length > 0) {
        found = true;
        targetRole = pList[0].role;
        await supabase.from('profiles').update({ password_hash: newHash }).eq('id', pList[0].id);
      }
    }

    if (!found) {
      return {
        success: false,
        message: 'Không tìm thấy tài khoản có Email và CCCD khớp nhau trên CSDL Supabase!',
      };
    }

    await supabase.from('profiles').update({ password_hash: newHash }).ilike('email', cleanEmail);

    return {
      success: true,
      message: `Đổi mật khẩu thành công trên CSDL Supabase cho ${targetRole}! Bạn có thể đăng nhập ngay bằng mật khẩu mới.`,
    };
  } catch (err: any) {
    console.error('Lỗi khi đổi mật khẩu qua Email & CCCD trên Supabase:', err);
    return {
      success: false,
      message: err.message || 'Lỗi hệ thống khi cập nhật mật khẩu lên Supabase!',
    };
  }
}

export async function changePasswordInSupabase(
  user: User,
  oldPasswordPlain: string,
  newPasswordPlain: string
): Promise<{ success: boolean; message: string }> {
  if (!supabase) {
    return { success: false, message: 'Chưa kết nối Supabase, chỉ cập nhật nội bộ.' };
  }

  try {
    if (user.passwordHash) {
      const isOldValid = await verifyPassword(oldPasswordPlain, user.passwordHash);
      if (!isOldValid) {
        return { success: false, message: 'Mật khẩu hiện tại không chính xác trên CSDL!' };
      }
    }

    const newHash = await hashPassword(newPasswordPlain.trim());

    if (user.role === 'admin') {
      await supabase
        .from('quan_tri_vien')
        .update({ password_hash: newHash })
        .or(`email.ilike.${user.email},ma_qtv.eq.${user.id}`);
    } else if (user.role === 'landlord') {
      await supabase
        .from('chu_tro')
        .update({ password_hash: newHash })
        .or(`email.ilike.${user.email},ma_chu_tro.eq.${user.id}`);
    } else {
      await supabase
        .from('nguoi_thue')
        .update({ password_hash: newHash })
        .or(`email.ilike.${user.email},ma_nt.eq.${user.id}`);
    }

    await supabase
      .from('profiles')
      .update({ password_hash: newHash })
      .or(`email.ilike.${user.email},id.eq.${user.id}`);

    return {
      success: true,
      message: 'Đã đổi mật khẩu thành công và đồng bộ mã băm an toàn vào CSDL Supabase!',
    };
  } catch (err: any) {
    console.error('Lỗi đổi mật khẩu Supabase:', err);
    return {
      success: false,
      message: err.message || 'Lỗi khi cập nhật mật khẩu trên Supabase!',
    };
  }
}

/**
 * Đồng bộ hoặc cập nhật hồ sơ người dùng lên Supabase (lưu vào bảng ERD + profiles)
 */
export async function saveProfileToSupabase(user: User): Promise<boolean> {
  if (!supabase || !user?.id) return false;

  try {
    if (user.role === 'landlord') {
      const { error: ctErr } = await supabase.from('chu_tro').upsert(
        {
          ma_chu_tro: user.id,
          ho_ten: user.name,
          sdt: user.phone,
          email: user.email,
          dia_chi: user.houseAddress || user.hometown || '',
          cccd: user.idCard || '',
          password_hash: user.passwordHash || undefined,
          avatar: user.avatar,
          host_code: user.hostCode,
          trang_thai: user.status,
        },
        { onConflict: 'ma_chu_tro' }
      );
      if (ctErr) handleSupabaseError('chu_tro', 'Lỗi ghi chu_tro vào Supabase', ctErr);
    } else if (user.role === 'tenant') {
      const { error: ntErr } = await supabase.from('nguoi_thue').upsert(
        {
          ma_nt: user.id,
          ho_ten: user.name,
          sdt: user.phone,
          email: user.email,
          cccd: user.idCard || '',
          dia_chi: user.hometown || user.houseAddress || '',
          password_hash: user.passwordHash || undefined,
          avatar: user.avatar,
          ma_phong: user.roomId || null,
          ma_chu_tro: user.landlordId || null,
          trang_thai: user.status,
        },
        { onConflict: 'ma_nt' }
      );
      if (ntErr) handleSupabaseError('nguoi_thue', 'Lỗi ghi nguoi_thue vào Supabase', ntErr);
    } else if (user.role === 'admin') {
      const { error: qtvErr } = await supabase.from('quan_tri_vien').upsert(
        {
          ma_qtv: user.id,
          ho_ten: user.name,
          sdt: user.phone,
          email: user.email,
          cccd: user.idCard || '',
          vai_tro: 'admin',
          password_hash: user.passwordHash || undefined,
          avatar: user.avatar,
          trang_thai: user.status,
        },
        { onConflict: 'ma_qtv' }
      );
      if (qtvErr) handleSupabaseError('quan_tri_vien', 'Lỗi ghi quan_tri_vien vào Supabase', qtvErr);
    }

    const payload = {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      avatar: user.avatar,
      age: user.age ?? 25,
      id_card: user.idCard || '',
      hometown: user.hometown || '',
      status: user.status,
      host_code: user.hostCode || null,
      landlord_id: user.landlordId || null,
      house_name: user.houseName || null,
      house_address: user.houseAddress || null,
      room_id: user.roomId || null,
      license_tier: user.licenseTier || (user.role === 'admin' ? 'enterprise' : user.role === 'landlord' ? 'pro' : 'standard'),
      password_hash: user.passwordHash || undefined,
      updated_at: new Date().toISOString(),
    };

    const { house_name, house_address, ...fallbackPayload } = payload;
    return await upsertWithColumnFallback(
      'profiles',
      payload,
      fallbackPayload,
      'id',
      'Lỗi ghi profiles vào Supabase'
    );
  } catch (err) {
    console.error('Supabase upsert error:', err);
    return false;
  }
}

export async function fetchUsersFromSupabase(): Promise<User[] | null> {
  if (!supabase) return null;

  try {
    const [{ data: profilesData, error }, { data: khuData }] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at', { ascending: false }),
      supabase.from('khu_tro').select('*'),
    ]);

    if (error || !profilesData) {
      if (error) handleSupabaseError('profiles', 'Lỗi tải profiles từ Supabase', error);
      return null;
    }

    const khuMap = new Map<string, any>();
    (khuData || []).forEach((k) => {
      if (k.ma_chu_tro) khuMap.set(String(k.ma_chu_tro), k);
    });

    return profilesData.map((dbRecord) => {
      const id = String(dbRecord.id);
      const khu = khuMap.get(id);
      return {
        id,
        name: dbRecord.name || 'Người dùng',
        email: dbRecord.email || '',
        phone: dbRecord.phone || '',
        role: (dbRecord.role as UserRole) || 'tenant',
        avatar: dbRecord.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
        age: dbRecord.age || 25,
        idCard: dbRecord.id_card || dbRecord.idCard || '',
        hometown: dbRecord.hometown || '',
        status: dbRecord.status || 'active',
        joinedAt: dbRecord.created_at || dbRecord.joined_at || new Date().toISOString(),
        hostCode: dbRecord.host_code || dbRecord.hostCode || undefined,
        landlordId: dbRecord.landlord_id || dbRecord.landlordId || undefined,
        houseName: khu?.ten_khu || dbRecord.house_name || dbRecord.houseName || undefined,
        houseAddress: khu?.dia_chi || dbRecord.house_address || dbRecord.houseAddress || undefined,
        roomId: dbRecord.room_id || dbRecord.roomId || undefined,
        licenseTier: dbRecord.license_tier || dbRecord.licenseTier || 'standard',
        passwordHash: dbRecord.password_hash || undefined,
      };
    });
  } catch (err) {
    console.error('Lỗi fetchUsersFromSupabase:', err);
    return null;
  }
}

/**
 * Đồng bộ thông tin khu trọ (khu_tro) lên Supabase SQL
 * Không ghi đè dia_chi thành chuỗi rỗng nếu houseAddress === undefined
 */
export async function saveClusterToSupabase(
  landlordId: string,
  houseName?: string,
  houseAddress?: string,
  houseCoverUrl?: string | null,
): Promise<boolean> {
  if (!supabase || !isValidLandlordId(landlordId)) return false;

  try {
    const clusterId = `khu_${landlordId}`;

    // Lấy dữ liệu hiện có (nếu có) để tránh làm mất tên hoặc địa chỉ khi chỉ cập nhật 1 phần
    const { data: existingRows } = await supabase
      .from('khu_tro')
      .select('*')
      .eq('ma_khu', clusterId)
      .limit(1);

    const existing = existingRows && existingRows.length > 0 ? existingRows[0] : null;
    const finalName =
      houseName !== undefined && houseName.trim() !== ''
        ? houseName.trim()
        : existing?.ten_khu || 'Dãy Trọ Của Tôi';
    const finalAddress =
      houseAddress !== undefined
        ? houseAddress.trim()
        : existing?.dia_chi || '';

    const { error } = await supabase.from('khu_tro').upsert(
      {
        ma_khu: clusterId,
        ma_chu_tro: landlordId,
        ten_khu: finalName,
        dia_chi: finalAddress,
        mo_ta: existing?.mo_ta || 'Khu trọ quản lý tự động hệ thống',
        ...(houseCoverUrl !== undefined ? { anh_bia_url: getRoomPhotoUrls([houseCoverUrl])[0] ?? null } : {}),
      },
      { onConflict: 'ma_khu' }
    );

    if (error) {
      handleSupabaseError('khu_tro', 'Lỗi lưu khu_tro vào Supabase', error);
      return false;
    }

    // Đồng bộ ngược lại sang chu_tro & profiles để luôn khớp
    const profilePatch: Record<string, any> = {
      house_name: finalName,
      updated_at: new Date().toISOString(),
    };
    if (houseAddress !== undefined) {
      profilePatch.house_address = finalAddress;
    }
    await supabase.from('profiles').update(profilePatch).eq('id', landlordId);
    if (houseAddress !== undefined) {
      await supabase.from('chu_tro').update({ dia_chi: finalAddress }).eq('ma_chu_tro', landlordId);
    }

    return true;
  } catch (err) {
    console.error('Lỗi lưu khu trọ vào Supabase:', err);
    return false;
  }
}

/**
 * Đồng bộ thông tin phòng trọ (phong) & thiết bị (thiet_bi) lên Supabase SQL
 */
export async function saveRoomToSupabase(
  room: Room,
  landlordId: string,
  houseName?: string,
  houseAddress?: string
): Promise<boolean> {
  if (!supabase || !room?.id) return false;

  try {
    const effectiveLandlordId = isValidLandlordId(room.landlordId) ? room.landlordId : landlordId;
    const clusterId = isValidLandlordId(effectiveLandlordId) ? `khu_${effectiveLandlordId}` : null;

    if (isValidLandlordId(effectiveLandlordId)) {
      await saveClusterToSupabase(effectiveLandlordId, houseName, houseAddress);
    }

    const ok = await upsertWithColumnFallback(
      'phong',
      {
        ma_phong: room.id,
        ma_chu_tro: isValidLandlordId(effectiveLandlordId) ? effectiveLandlordId : null,
        ma_khu: clusterId,
        so_phong: room.roomNumber,
        loai_phong: `Tầng ${room.floor || 1}`,
        dien_tich: room.areaM2 || 20,
        gia_thue: room.basePrice || 0,
        mo_ta: room.description || (room.amenities || []).join(', '),
        trang_thai: room.status || 'available',
        chi_so_dien_dau: room.electricityMeterStart || 0,
        chi_so_nuoc_dau: room.waterMeterStart || 0,
        chi_tiet: room,
      },
      room.imageUrls !== undefined ? null : {
        ma_phong: room.id,
        ma_khu: clusterId,
        so_phong: room.roomNumber,
        loai_phong: `Tầng ${room.floor || 1}`,
        dien_tich: room.areaM2 || 20,
        gia_thue: room.basePrice || 0,
        mo_ta: room.description || (room.amenities || []).join(', '),
        trang_thai: room.status || 'available',
      },
      'ma_phong',
      'Lỗi lưu phong vào Supabase'
    );
    if (!ok) return false;

    // Đồng bộ tiện nghi phòng sang bảng thiet_bi
    if (!missingTablesCache.has('thiet_bi')) {
      await supabase.from('thiet_bi').delete().eq('ma_phong', room.id);
      if (Array.isArray(room.amenities) && room.amenities.length > 0) {
        const equipRows = room.amenities.map((ten, idx) => ({
          ma_tb: `tb_${room.id}_${idx}`,
          ma_phong: room.id,
          ten_tb: ten,
          loai_tb: 'Tiện nghi phòng',
          ngay_lap: toIsoDate(),
          trang_thai: 'hoat_dong',
        }));
        const { error: tbErr } = await supabase.from('thiet_bi').upsert(equipRows, { onConflict: 'ma_tb' });
        if (tbErr) handleSupabaseError('thiet_bi', 'Lỗi lưu thiet_bi vào Supabase', tbErr);
      }
    }

    return true;
  } catch (err) {
    console.error('Lỗi lưu phòng vào Supabase:', err);
    return false;
  }
}

export async function deleteRoomFromSupabase(roomId: string): Promise<void> {
  if (!supabase || !roomId) return;
  try {
    if (!missingTablesCache.has('thiet_bi')) await supabase.from('thiet_bi').delete().eq('ma_phong', roomId);
    if (!missingTablesCache.has('chi_so')) await supabase.from('chi_so').delete().eq('ma_phong', roomId);
    const { error } = await supabase.from('phong').delete().eq('ma_phong', roomId);
    if (error) handleSupabaseError('phong', 'Lỗi xóa phong trên Supabase', error);
  } catch (err) {
    console.error('Lỗi deleteRoomFromSupabase:', err);
  }
}

export async function fetchRoomsFromSupabase(): Promise<Room[] | null> {
  if (!supabase || missingTablesCache.has('phong')) return null;
  try {
    const [{ data, error }, { data: equipData }] = await Promise.all([
      supabase.from('phong').select('*'),
      missingTablesCache.has('thiet_bi') ? Promise.resolve({ data: [] }) : supabase.from('thiet_bi').select('*'),
    ]);

    if (error || !data) {
      if (error) handleSupabaseError('phong', 'Lỗi tải phong từ Supabase', error);
      return null;
    }

    const equipByRoom = new Map<string, string[]>();
    (equipData || []).forEach((e) => {
      if (!e.ma_phong) return;
      const list = equipByRoom.get(e.ma_phong) || [];
      list.push(e.ten_tb);
      equipByRoom.set(e.ma_phong, list);
    });

    return data.map((row) => {
      if (row.chi_tiet && typeof row.chi_tiet === 'object') {
        const detail = row.chi_tiet as Room;
        return {
          ...detail,
          id: row.ma_phong,
          landlordId: detail.landlordId || row.ma_chu_tro || '',
          roomNumber: detail.roomNumber || row.so_phong,
          areaM2: Number(detail.areaM2 ?? row.dien_tich ?? 20),
          basePrice: Number(detail.basePrice ?? row.gia_thue ?? 0),
          status: (detail.status || row.trang_thai || 'available') as Room['status'],
          electricityMeterStart: Number(detail.electricityMeterStart ?? row.chi_so_dien_dau ?? 0),
          waterMeterStart: Number(detail.waterMeterStart ?? row.chi_so_nuoc_dau ?? 0),
          amenities: Array.isArray(detail.amenities)
            ? detail.amenities
            : equipByRoom.get(row.ma_phong) || (row.mo_ta ? String(row.mo_ta).split(',').map((s: string) => s.trim()).filter(Boolean) : []),
        };
      }
      const floorMatch = String(row.loai_phong || '').match(/\d+/);
      return {
        id: row.ma_phong,
        landlordId: row.ma_chu_tro || '',
        roomNumber: row.so_phong,
        floor: floorMatch ? Number(floorMatch[0]) : 1,
        areaM2: Number(row.dien_tich ?? 20),
        basePrice: Number(row.gia_thue ?? 0),
        amenities: equipByRoom.get(row.ma_phong) || (row.mo_ta ? String(row.mo_ta).split(',').map((s: string) => s.trim()).filter(Boolean) : []),
        status: (row.trang_thai || 'available') as Room['status'],
        securityStatus: 'secure',
        electricityMeterStart: Number(row.chi_so_dien_dau ?? 0),
        waterMeterStart: Number(row.chi_so_nuoc_dau ?? 0),
        description: row.mo_ta || '',
      };
    });
  } catch (err) {
    console.error('Lỗi fetchRoomsFromSupabase:', err);
    return null;
  }
}

/**
 * Đồng bộ hợp đồng (hop_dong_thue) lên Supabase SQL
 */
export async function saveContractToSupabase(contract: Contract): Promise<boolean> {
  if (!supabase || !contract?.id || missingTablesCache.has('hop_dong_thue')) return false;
  try {
    return await upsertWithColumnFallback(
      'hop_dong_thue',
      {
        ma_hd: contract.id,
        ma_phong: contract.roomId,
        ma_nguoi_thue: contract.tenantId,
        ma_chu_tro: contract.landlordId,
        ngay_bat_dau: toIsoDate(contract.startDate),
        ngay_ket_thuc: toIsoDate(contract.endDate),
        tien_coc: contract.depositAmount || 0,
        tien_thue_thang: contract.monthlyRent || 0,
        trang_thai: contract.status || 'active',
        chi_tiet: contract,
      },
      {
        ma_hd: contract.id,
        ma_phong: contract.roomId,
        ma_nguoi_thue: contract.tenantId,
        ngay_bat_dau: toIsoDate(contract.startDate),
        ngay_ket_thuc: toIsoDate(contract.endDate),
        tien_coc: contract.depositAmount || 0,
        tien_thue_thang: contract.monthlyRent || 0,
        trang_thai: contract.status || 'active',
      },
      'ma_hd',
      'Lỗi lưu hop_dong_thue vào Supabase'
    );
  } catch (err) {
    console.error('Lỗi lưu hợp đồng vào Supabase:', err);
    return false;
  }
}

export async function deleteContractFromSupabase(contractId: string): Promise<void> {
  if (!supabase || !contractId || missingTablesCache.has('hop_dong_thue')) return;
  try {
    const { error } = await supabase.from('hop_dong_thue').delete().eq('ma_hd', contractId);
    if (error) handleSupabaseError('hop_dong_thue', 'Lỗi xóa hop_dong_thue trên Supabase', error);
  } catch (err) {
    console.error('Lỗi deleteContractFromSupabase:', err);
  }
}

export async function fetchContractsFromSupabase(): Promise<Contract[] | null> {
  if (!supabase || missingTablesCache.has('hop_dong_thue')) return null;
  try {
    const { data, error } = await supabase.from('hop_dong_thue').select('*');
    if (error || !data) {
      if (error) handleSupabaseError('hop_dong_thue', 'Lỗi tải hop_dong_thue từ Supabase', error);
      return null;
    }
    return data.map((row) => {
      if (row.chi_tiet && typeof row.chi_tiet === 'object') {
        return { ...(row.chi_tiet as Contract), id: row.ma_hd };
      }
      return {
        id: row.ma_hd,
        contractCode: `HĐ-${row.ma_hd}`,
        tenantId: row.ma_nguoi_thue || '',
        tenantName: 'Khách thuê',
        tenantPhone: '',
        tenantIdCard: '',
        landlordId: row.ma_chu_tro || '',
        landlordName: 'Chủ trọ',
        roomId: row.ma_phong || '',
        roomNumber: row.ma_phong || '',
        startDate: row.ngay_bat_dau,
        endDate: row.ngay_ket_thuc,
        depositAmount: Number(row.tien_coc ?? 0),
        monthlyRent: Number(row.tien_thue_thang ?? 0),
        prepaidMonthsRemaining: 0,
        terms: [],
        status: (row.trang_thai || 'active') as Contract['status'],
        signedAt: row.ngay_bat_dau,
      };
    });
  } catch (err) {
    console.error('Lỗi fetchContractsFromSupabase:', err);
    return null;
  }
}

/**
 * Đồng bộ hóa đơn (hoa_don) lên Supabase SQL
 */
export async function saveInvoiceToSupabase(invoice: Invoice, contractId?: string): Promise<boolean> {
  if (!supabase || !invoice?.id || missingTablesCache.has('hoa_don')) return false;
  try {
    return await upsertWithColumnFallback(
      'hoa_don',
      {
        ma_hdon: invoice.id,
        ma_hd: contractId || null,
        ma_chu_tro: invoice.landlordId || null,
        ma_phong: invoice.roomId || null,
        ma_nt: invoice.tenantId || null,
        thang_nam: invoice.monthYear,
        chi_so_cu: invoice.electricityStart || 0,
        chi_so_moi: invoice.electricityEnd || 0,
        tong_tien: invoice.totalAmount || 0,
        ngay_lap: toIsoDate(invoice.createdAt),
        trang_thai: invoice.status || 'pending',
        chi_tiet: invoice,
      },
      {
        ma_hdon: invoice.id,
        ma_hd: contractId || null,
        thang_nam: invoice.monthYear,
        chi_so_cu: invoice.electricityStart || 0,
        chi_so_moi: invoice.electricityEnd || 0,
        tong_tien: invoice.totalAmount || 0,
        ngay_lap: toIsoDate(invoice.createdAt),
        trang_thai: invoice.status || 'pending',
      },
      'ma_hdon',
      'Lỗi lưu hoa_don vào Supabase'
    );
  } catch (err) {
    console.error('Lỗi lưu hóa đơn vào Supabase:', err);
    return false;
  }
}

export async function savePaymentAndReceiptToSupabase(invoice: Invoice, contractId?: string): Promise<void> {
  if (!supabase || !invoice?.id) return;
  try {
    if (!missingTablesCache.has('thanh_toan')) {
      const paymentId = `tt_${invoice.id}`;
      const { error: ttErr } = await supabase.from('thanh_toan').upsert(
        {
          ma_tt: paymentId,
          ma_hdon: invoice.id,
          so_tien: invoice.totalAmount || 0,
          phuong_thuc: invoice.paymentMethod || 'vietqr',
          ma_gd_vietqr: invoice.transactionRef || '',
          ngay_thanh_toan: new Date().toISOString(),
          trang_thai: invoice.status === 'verified_by_host' ? 'verified' : 'completed',
        },
        { onConflict: 'ma_tt' }
      );
      if (ttErr) handleSupabaseError('thanh_toan', 'Lỗi lưu thanh_toan vào Supabase', ttErr);
    }

    if (!missingTablesCache.has('phieu_thu')) {
      const receiptId = `pt_${invoice.id}`;
      const { error: ptErr } = await supabase.from('phieu_thu').upsert(
        {
          ma_pt: receiptId,
          ma_hd: contractId || null,
          ma_nt: invoice.tenantId || null,
          ngay_thu: new Date().toISOString(),
          so_tien: invoice.totalAmount || 0,
          ghi_chu: `Thu tiền ${invoice.invoiceCode} (${invoice.roomNumber} - ${invoice.monthYear})`,
        },
        { onConflict: 'ma_pt' }
      );
      if (ptErr) handleSupabaseError('phieu_thu', 'Lỗi lưu phieu_thu vào Supabase', ptErr);
    }
  } catch (err) {
    console.error('Lỗi savePaymentAndReceiptToSupabase:', err);
  }
}

export async function fetchInvoicesFromSupabase(): Promise<Invoice[] | null> {
  if (!supabase || missingTablesCache.has('hoa_don')) return null;
  try {
    const { data, error } = await supabase.from('hoa_don').select('*').order('ngay_lap', { ascending: false });
    if (error || !data) {
      if (error) handleSupabaseError('hoa_don', 'Lỗi tải hoa_don từ Supabase', error);
      return null;
    }
    return data
      .filter((row) => row.chi_tiet && typeof row.chi_tiet === 'object')
      .map((row) => ({ ...(row.chi_tiet as Invoice), id: row.ma_hdon }));
  } catch (err) {
    console.error('Lỗi fetchInvoicesFromSupabase:', err);
    return null;
  }
}

/**
 * Yêu cầu gia nhập (dang_ky)
 */
export async function saveJoinRequestToSupabase(req: JoinRequest): Promise<boolean> {
  if (!supabase || !req?.id || missingTablesCache.has('dang_ky')) return false;
  try {
    return await upsertWithColumnFallback(
      'dang_ky',
      {
        ma_dk: req.id,
        ma_nt: req.tenantId,
        ma_phong: req.roomIdRequested || null,
        ma_chu_tro: req.landlordId || null,
        ngay_hen: toIsoDate(),
        trang_thai: req.status || 'pending',
        chi_tiet: req,
      },
      {
        ma_dk: req.id,
        ma_nt: req.tenantId,
        ma_phong: req.roomIdRequested || null,
        ngay_hen: toIsoDate(),
        trang_thai: req.status || 'pending',
      },
      'ma_dk',
      'Lỗi lưu dang_ky vào Supabase'
    );
  } catch (err) {
    console.error('Lỗi saveJoinRequestToSupabase:', err);
    return false;
  }
}

export async function fetchJoinRequestsFromSupabase(): Promise<JoinRequest[] | null> {
  if (!supabase || missingTablesCache.has('dang_ky')) return null;
  try {
    const { data, error } = await supabase.from('dang_ky').select('*');
    if (error || !data) {
      if (error) handleSupabaseError('dang_ky', 'Lỗi tải dang_ky từ Supabase', error);
      return null;
    }
    return data
      .filter((row) => row.chi_tiet && typeof row.chi_tiet === 'object')
      .map((row) => ({ ...(row.chi_tiet as JoinRequest), id: row.ma_dk }));
  } catch (err) {
    console.error('Lỗi fetchJoinRequestsFromSupabase:', err);
    return null;
  }
}

/**
 * Phiếu bảo trì / sự cố (bao_tri)
 */
export async function saveIssueToSupabase(issue: IssueTicket): Promise<boolean> {
  if (!supabase || !issue?.id || missingTablesCache.has('bao_tri')) return false;
  try {
    return await upsertWithColumnFallback(
      'bao_tri',
      {
        ma_bt: issue.id,
        ma_phong: issue.roomId || null,
        ma_nt: issue.tenantId || null,
        ma_chu_tro: issue.landlordId || null,
        mo_ta_su_co: issue.description || issue.title,
        trang_thai: issue.status || 'pending',
        chi_tiet: issue,
      },
      {
        ma_bt: issue.id,
        ma_phong: issue.roomId || null,
        ma_nt: issue.tenantId || null,
        mo_ta_su_co: issue.description || issue.title,
        trang_thai: issue.status || 'pending',
      },
      'ma_bt',
      'Lỗi lưu bao_tri vào Supabase'
    );
  } catch (err) {
    console.error('Lỗi saveIssueToSupabase:', err);
    return false;
  }
}

export async function fetchIssuesFromSupabase(): Promise<IssueTicket[] | null> {
  if (!supabase || missingTablesCache.has('bao_tri')) return null;
  try {
    const { data, error } = await supabase.from('bao_tri').select('*').order('ngay_yc', { ascending: false });
    if (error || !data) {
      if (error) handleSupabaseError('bao_tri', 'Lỗi tải bao_tri từ Supabase', error);
      return null;
    }
    return data
      .filter((row) => row.chi_tiet && typeof row.chi_tiet === 'object')
      .map((row) => ({ ...(row.chi_tiet as IssueTicket), id: row.ma_bt }));
  } catch (err) {
    console.error('Lỗi fetchIssuesFromSupabase:', err);
    return null;
  }
}

/**
 * Phản hồi & Khiếu nại (phan_hoi)
 */
export async function saveComplaintToSupabase(comp: ComplaintReport): Promise<boolean> {
  if (!supabase || !comp?.id || missingTablesCache.has('phan_hoi')) return false;
  try {
    return await upsertWithColumnFallback(
      'phan_hoi',
      {
        ma_ph: comp.id,
        ma_nt: comp.userId || null,
        ma_chu_tro: comp.targetLandlordId || null,
        noi_dung: comp.content || comp.title,
        trang_thai: comp.status || 'open',
        chi_tiet: comp,
      },
      {
        ma_ph: comp.id,
        ma_nt: comp.userId || null,
        noi_dung: comp.content || comp.title,
        trang_thai: comp.status || 'open',
      },
      'ma_ph',
      'Lỗi lưu phan_hoi vào Supabase'
    );
  } catch (err) {
    console.error('Lỗi saveComplaintToSupabase:', err);
    return false;
  }
}

export async function fetchComplaintsFromSupabase(): Promise<ComplaintReport[] | null> {
  if (!supabase || missingTablesCache.has('phan_hoi')) return null;
  try {
    const { data, error } = await supabase.from('phan_hoi').select('*').order('ngay_ph', { ascending: false });
    if (error || !data) {
      if (error) handleSupabaseError('phan_hoi', 'Lỗi tải phan_hoi từ Supabase', error);
      return null;
    }
    return data
      .filter((row) => row.chi_tiet && typeof row.chi_tiet === 'object')
      .map((row) => ({ ...(row.chi_tiet as ComplaintReport), id: row.ma_ph }));
  } catch (err) {
    console.error('Lỗi fetchComplaintsFromSupabase:', err);
    return null;
  }
}

/**
 * Chỉ số điện nước (chi_so)
 */
export async function saveTelemetryToSupabase(item: RealtimeTelemetry, recordedBy = 'Hệ thống'): Promise<boolean> {
  if (!supabase || !item?.roomId || missingTablesCache.has('chi_so')) return false;
  try {
    const monthYear = `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`;
    return await upsertWithColumnFallback(
      'chi_so',
      {
        ma_cs: `cs_${item.roomId}`,
        ma_phong: item.roomId,
        thang_nam: monthYear,
        chi_so_dien: item.currentKwh || 0,
        chi_so_nuoc: item.currentWaterM3 || 0,
        ngay_ghi: new Date().toISOString(),
        nguoi_ghi: recordedBy,
        chi_tiet: item,
      },
      {
        ma_cs: `cs_${item.roomId}`,
        ma_phong: item.roomId,
        thang_nam: monthYear,
        chi_so_dien: item.currentKwh || 0,
        chi_so_nuoc: item.currentWaterM3 || 0,
        ngay_ghi: new Date().toISOString(),
        nguoi_ghi: recordedBy,
      },
      'ma_cs',
      'Lỗi lưu chi_so vào Supabase'
    );
  } catch (err) {
    console.error('Lỗi saveTelemetryToSupabase:', err);
    return false;
  }
}

export async function fetchTelemetryFromSupabase(): Promise<Record<string, RealtimeTelemetry> | null> {
  if (!supabase || missingTablesCache.has('chi_so')) return null;
  try {
    const { data, error } = await supabase.from('chi_so').select('*');
    if (error || !data) {
      if (error) handleSupabaseError('chi_so', 'Lỗi tải chi_so từ Supabase', error);
      return null;
    }
    const dict: Record<string, RealtimeTelemetry> = {};
    data.forEach((row) => {
      if (!row.ma_phong) return;
      if (row.chi_tiet && typeof row.chi_tiet === 'object') {
        dict[row.ma_phong] = {
          ...(row.chi_tiet as RealtimeTelemetry),
          roomId: row.ma_phong,
          currentKwh: Number(row.chi_so_dien ?? (row.chi_tiet as RealtimeTelemetry).currentKwh ?? 0),
          currentWaterM3: Number(row.chi_so_nuoc ?? (row.chi_tiet as RealtimeTelemetry).currentWaterM3 ?? 0),
        };
      } else {
        dict[row.ma_phong] = {
          roomId: row.ma_phong,
          currentKwh: Number(row.chi_so_dien ?? 0),
          currentWaterM3: Number(row.chi_so_nuoc ?? 0),
          voltage: 220,
          currentAmps: 0,
          powerWatts: 0,
          waterFlowRateLpm: 0,
          lastTelemetryPing: 'Từ SQL',
          dailyKwhTrend: [],
          dailyWaterTrend: [],
          aiAnomalyFlag: false,
        };
      }
    });
    return dict;
  } catch (err) {
    console.error('Lỗi fetchTelemetryFromSupabase:', err);
    return null;
  }
}

/**
 * Thông báo (thong_bao)
 */
export async function saveNotificationToSupabase(notif: AppNotification): Promise<boolean> {
  if (!supabase || !notif?.id || missingTablesCache.has('thong_bao')) return false;
  try {
    const { error } = await supabase.from('thong_bao').upsert(
      {
        id: notif.id,
        sender_id: notif.senderId,
        sender_name: notif.senderName,
        receiver_id: notif.receiverId,
        landlord_id: notif.landlordId || null,
        type: notif.type,
        title: notif.title,
        message: notif.message,
        timestamp: notif.timestamp,
        is_read: notif.isRead,
        priority: notif.priority,
        action_url: notif.actionUrl || null,
      },
      { onConflict: 'id' }
    );
    if (error) {
      handleSupabaseError('thong_bao', 'Lỗi lưu thong_bao vào Supabase', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Lỗi saveNotificationToSupabase:', err);
    return false;
  }
}

export async function fetchNotificationsFromSupabase(): Promise<AppNotification[] | null> {
  if (!supabase || missingTablesCache.has('thong_bao')) return null;
  try {
    const { data, error } = await supabase
      .from('thong_bao')
      .select('*')
      .order('created_at', { ascending: false });
    if (error || !data) {
      if (error) handleSupabaseError('thong_bao', 'Lỗi tải thong_bao từ Supabase', error);
      return null;
    }
    return data.map((row) => ({
      id: row.id,
      senderId: row.sender_id || '',
      senderName: row.sender_name || 'Hệ thống',
      receiverId: row.receiver_id || 'all',
      landlordId: row.landlord_id || undefined,
      type: row.type || 'general',
      title: row.title || '',
      message: row.message || '',
      timestamp: row.timestamp || '',
      isRead: Boolean(row.is_read),
      priority: row.priority || 'normal',
      actionUrl: row.action_url || undefined,
    }));
  } catch (err) {
    console.error('Lỗi fetchNotificationsFromSupabase:', err);
    return null;
  }
}

/**
 * Giấy phép hệ thống (giay_phep)
 */
export async function saveLicenseToSupabase(license: SystemLicense): Promise<boolean> {
  if (!supabase || !license?.id || missingTablesCache.has('giay_phep')) return false;
  try {
    const { error } = await supabase.from('giay_phep').upsert(
      {
        id: license.id,
        landlord_id: license.landlordId,
        data: license,
      },
      { onConflict: 'id' }
    );
    if (error) {
      handleSupabaseError('giay_phep', 'Lỗi lưu giay_phep vào Supabase', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Lỗi saveLicenseToSupabase:', err);
    return false;
  }
}

export async function fetchLicensesFromSupabase(): Promise<SystemLicense[] | null> {
  if (!supabase || missingTablesCache.has('giay_phep')) return null;
  try {
    const { data, error } = await supabase.from('giay_phep').select('*');
    if (error || !data) {
      if (error) handleSupabaseError('giay_phep', 'Lỗi tải giay_phep từ Supabase', error);
      return null;
    }
    return data.map((row) => ({ ...(row.data as SystemLicense), id: row.id }));
  } catch (err) {
    console.error('Lỗi fetchLicensesFromSupabase:', err);
    return null;
  }
}

/**
 * Nhật ký an ninh (nhat_ky_an_ninh)
 */
export async function saveSecurityLogToSupabase(log: SecurityEventLog): Promise<boolean> {
  if (!supabase || !log?.id || missingTablesCache.has('nhat_ky_an_ninh')) return false;
  try {
    const { error } = await supabase.from('nhat_ky_an_ninh').upsert(
      {
        id: log.id,
        landlord_id: log.landlordId,
        data: log,
      },
      { onConflict: 'id' }
    );
    if (error) {
      handleSupabaseError('nhat_ky_an_ninh', 'Lỗi lưu nhat_ky_an_ninh vào Supabase', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('Lỗi saveSecurityLogToSupabase:', err);
    return false;
  }
}

export async function fetchSecurityLogsFromSupabase(): Promise<SecurityEventLog[] | null> {
  if (!supabase || missingTablesCache.has('nhat_ky_an_ninh')) return null;
  try {
    const { data, error } = await supabase
      .from('nhat_ky_an_ninh')
      .select('*')
      .order('created_at', { ascending: false });
    if (error || !data) {
      if (error) handleSupabaseError('nhat_ky_an_ninh', 'Lỗi tải nhat_ky_an_ninh từ Supabase', error);
      return null;
    }
    return data.map((row) => ({ ...(row.data as SecurityEventLog), id: row.id }));
  } catch (err) {
    console.error('Lỗi fetchSecurityLogsFromSupabase:', err);
    return null;
  }
}

/**
 * Cài đặt chủ trọ & Biểu giá dịch vụ (cai_dat_he_thong + dich_vu + khu_tro)
 */
export async function saveSettingsToSupabase(
  st: LandlordSettings,
  houseCoverUrl?: string | null,
  requirePublicPricing = false,
): Promise<boolean> {
  if (!supabase) return false;
  try {
    const targetId = isValidLandlordId(st.landlordId) ? st.landlordId : 'main';
    let settingsSaved = false;

    if (!missingTablesCache.has('cai_dat_he_thong')) {
      const { error } = await supabase.from('cai_dat_he_thong').upsert(
        {
          id: targetId,
          landlord_id: targetId,
          data: st,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (error) {
        handleSupabaseError('cai_dat_he_thong', 'Lỗi lưu cai_dat_he_thong vào Supabase', error);
      } else {
        settingsSaved = true;
      }
    }

    if (isValidLandlordId(targetId)) {
      const clusterOk = await saveClusterToSupabase(targetId, st.houseName, st.houseAddress, houseCoverUrl);
      let servicesSaved = false;

      if (!missingTablesCache.has('dich_vu')) {
        const serviceRowsWithHost = [
          {
            ma_dv: `dv_dien_${targetId}`,
            ma_chu_tro: targetId,
            ten_dv: 'Điện sinh hoạt',
            don_gia: st.electricityRate ?? 3500,
            ghi_chu: 'Tính theo kWh đồng hồ',
          },
          {
            ma_dv: `dv_nuoc_${targetId}`,
            ma_chu_tro: targetId,
            ten_dv: 'Nước sinh hoạt',
            don_gia: st.waterRate ?? 25000,
            ghi_chu: 'Tính theo m3 đồng hồ',
          },
          {
            ma_dv: `dv_rac_${targetId}`,
            ma_chu_tro: targetId,
            ten_dv: 'Thu gom rác',
            don_gia: st.garbageFee || 40000,
            ghi_chu: 'Cố định hàng tháng/phòng',
          },
          {
            ma_dv: `dv_wifi_${targetId}`,
            ma_chu_tro: targetId,
            ten_dv: 'Internet Wifi tốc độ cao',
            don_gia: st.internetFee || 80000,
            ghi_chu: 'Cố định hàng tháng/phòng',
          },
          {
            ma_dv: `dv_quanly_${targetId}`,
            ma_chu_tro: targetId,
            ten_dv: 'Phí dịch vụ & quản lý chung',
            don_gia: st.serviceFee || 50000,
            ghi_chu: 'Cố định hàng tháng/phòng',
          },
        ];
        const serviceRowsFallback = serviceRowsWithHost.map(({ ma_chu_tro, ...rest }) => rest);
        servicesSaved = await upsertWithColumnFallback(
          'dich_vu',
          serviceRowsWithHost,
          serviceRowsFallback,
          'ma_dv',
          'Lỗi lưu dich_vu vào Supabase'
        );
      }

      return requirePublicPricing ? settingsSaved && clusterOk && servicesSaved : settingsSaved || clusterOk;
    }

    return settingsSaved;
  } catch (err) {
    console.error('Lỗi saveSettingsToSupabase:', err);
    return false;
  }
}

export async function fetchSettingsFromSupabase(landlordId: string): Promise<LandlordSettings | null> {
  if (!supabase) return null;
  try {
    const targetId = isValidLandlordId(landlordId) ? landlordId : 'main';
    const [cfgRes, khuRes] = await Promise.all([
      missingTablesCache.has('cai_dat_he_thong')
        ? Promise.resolve({ data: null, error: null })
        : supabase.from('cai_dat_he_thong').select('*').in('id', Array.from(new Set([targetId, 'main']))),
      isValidLandlordId(targetId)
        ? supabase.from('khu_tro').select('*').eq('ma_khu', `khu_${targetId}`).eq('ma_chu_tro', targetId).limit(1)
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (cfgRes.error) {
      handleSupabaseError('cai_dat_he_thong', 'Lỗi tải cai_dat_he_thong từ Supabase', cfgRes.error);
    }

    const cfgRows = cfgRes.data;
    const khuRows = khuRes.data;
    const own = cfgRows?.find((row) => row.id === targetId);
    const shared = cfgRows?.find((row) => row.id === 'main');
    const cfg = own?.data as LandlordSettings | undefined;
    const khu = khuRows && khuRows.length > 0 ? khuRows[0] : null;

    if (cfg || shared) {
      const featureFlags = {
        ...DEFAULT_FEATURE_FLAGS, ...cfg?.featureFlags, ...shared?.data?.landlordFeatureFlags?.[targetId],
        ...shared?.admin_feature_flags, ...own?.admin_feature_flags,
      };
      return {
        ...cfg,
        featureFlags,
        adminAlarmReason: shared?.admin_alarm_reason || undefined,
        landlordId: isValidLandlordId(targetId) ? targetId : cfg?.landlordId,
        houseName: khu?.ten_khu || cfg?.houseName,
        houseAddress: khu?.dia_chi ?? cfg?.houseAddress,
        houseCoverUrl: getRoomPhotoUrls([khu?.anh_bia_url])[0] ?? null,
      } as LandlordSettings;
    }

    return null;
  } catch (err) {
    console.error('Lỗi fetchSettingsFromSupabase:', err);
    return null;
  }
}
