import { rentalRpc } from '../lib/rentalViewings';
import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import confetti from 'canvas-confetti';
import {
  isSupabaseConfigured,
  verifyUserWithSupabase,
  supabase,
  saveProfileToSupabase,
  fetchUsersFromSupabase,
  resetPasswordWithEmailAndCccd,
  changePasswordInSupabase,
  saveClusterToSupabase,
  saveRoomToSupabase,
  deleteRoomFromSupabase,
  fetchRoomsFromSupabase,
  saveInvoiceToSupabase,
  savePaymentAndReceiptToSupabase,
  fetchInvoicesFromSupabase,
  saveContractToSupabase,
  deleteContractFromSupabase,
  fetchContractsFromSupabase,
  saveJoinRequestToSupabase,
  fetchJoinRequestsFromSupabase,
  saveIssueToSupabase,
  fetchIssuesFromSupabase,
  saveComplaintToSupabase,
  fetchComplaintsFromSupabase,
  saveTelemetryToSupabase,
  fetchTelemetryFromSupabase,
  saveNotificationToSupabase,
  fetchNotificationsFromSupabase,
  saveLicenseToSupabase,
  fetchLicensesFromSupabase,
  saveSecurityLogToSupabase,
  fetchSecurityLogsFromSupabase,
  saveSettingsToSupabase,
  fetchSettingsFromSupabase,
} from '../lib/supabase';
import {
  hashPassword,
  verifyPassword,
  ADMIN_PASSWORD_HASH,
} from '../lib/security';
import {
  User,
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
  UserRole,
  SystemFeatureFlags,
} from '../types';
import {
  ADMIN_USER,
  DEFAULT_FEATURE_FLAGS,
  INITIAL_USERS,
  INITIAL_LANDLORD_SETTINGS,
  INITIAL_ROOMS,
  INITIAL_CONTRACTS,
  INITIAL_INVOICES,
  INITIAL_ISSUES,
  INITIAL_NOTIFICATIONS,
  INITIAL_JOIN_REQUESTS,
  INITIAL_TELEMETRY,
  INITIAL_LICENSES,
  INITIAL_COMPLAINTS,
  INITIAL_SECURITY_LOGS,
  generateRandomHostCode,
} from '../mockData';

interface RentalContextType {
  acceptVerifiedAccount: (user: User) => Promise<void>;
  // Current active session & auth
  isAuthenticated: boolean;
  isSupabaseConnected: boolean;
  login: (identifier: string, password?: string, role?: UserRole) => Promise<{ success: boolean; message: string; user?: User; fromSupabase?: boolean }>;
  registerUser: (userData: {
    name: string;
    phone: string;
    password?: string;
    email?: string;
    idCard?: string;
    role: UserRole;
    houseName?: string;
    houseAddress?: string;
  }) => Promise<{ success: boolean; message: string; user?: User }>;
  logout: () => void;

  currentUser: User;
  setCurrentUser: (user: User) => void;
  users: User[];
  switchUserById: (userId: string) => void;
  switchRoleQuick: (role: UserRole) => void;

  // Data Collections
  currentHouseName: string;
  settings: LandlordSettings;
  rooms: Room[];
  contracts: Contract[];
  invoices: Invoice[];
  issues: IssueTicket[];
  notifications: AppNotification[];
  joinRequests: JoinRequest[];
  telemetry: Record<string, RealtimeTelemetry>;
  licenses: SystemLicense[];
  complaints: ComplaintReport[];
  securityLogs: SecurityEventLog[];

  // Quick unread notif counter
  unreadNotifsCount: number;
  markNotificationAsRead: (id: string) => Promise<void>;
  markAllNotificationsAsRead: () => Promise<void>;

  // Actions - Tenant / Landlord Connection
  submitHostCode: (code: string, tenantId: string, requestedRoomId?: string) => { success: boolean; message: string };
  approveJoinRequest: (requestId: string, roomId: string) => void;
  rejectJoinRequest: (requestId: string) => void;
  removeTenantFromRoom: (roomId: string, tenantId: string) => void;
  checkoutTenant: (tenantId: string) => void;

  // Actions - Google Sheet & Apps Script Webhook Sync
  syncToGoogleSheet: (
    action: 'ADD' | 'DELETE' | 'UPDATE' | 'sync_all' | 'new_contract',
    tenantData?: {
      id?: string;
      roomNumber?: string;
      tenantName?: string;
      name?: string;
      phone?: string;
      identityCard?: string;
      idCard?: string;
      startDate?: string;
      endDate?: string;
      monthlyRent?: number;
      price?: number;
      depositAmount?: number;
      deposit?: number;
      status?: string;
    },
    allTenantsData?: Array<{
      roomNumber: string;
      tenantName: string;
      phone: string;
      identityCard: string;
      startDate: string;
      endDate: string;
      price: number;
      deposit: number;
      status: string;
    }>
  ) => Promise<{ success: boolean; message: string }>;
  syncAllTenantsToGoogleSheet: () => Promise<{ success: boolean; count: number; message: string }>;
  testGoogleSheetConnection: (testUrl?: string) => Promise<{ success: boolean; message: string }>;
  updateGoogleSheetSettings: (webhookUrl: string, enabled: boolean) => void;

  // Actions - Room Management & Utility Meters
  addRoom: (roomData: Omit<Room, 'id' | 'landlordId' | 'doorLockState' | 'securityStatus'>, roomId?: string) => Promise<boolean>;
  updateRoom: (roomId: string, updates: Partial<Room>) => Promise<boolean>;
  deleteRoom: (roomId: string) => void;
  updateRoomMeterReading: (roomId: string, currentKwh: number, currentWaterM3: number) => void;

  // Actions - Pricing & Broadcast
  updatePricing: (updates: Partial<LandlordSettings>, sendBroadcastNotice?: boolean) => Promise<boolean>;
  broadcastNotice: (title: string, message: string, priority?: 'normal' | 'high' | 'urgent') => void;

  // Actions - Contract Management
  updateContract: (contractId: string, updates: Partial<Contract>) => void;
  createContractCustom: (contract: Omit<Contract, 'id' | 'contractCode' | 'signedAt'>) => void;
  deleteContract: (contractId: string) => void;

  // Actions - Invoices & Payments
  createManualInvoice: (data: {
    roomId: string;
    monthYear: string;
    extraFee: number;
    extraFeeReason: string;
    applyToAllRooms?: boolean;
    electricityStart?: number;
    electricityEnd?: number;
    waterStart?: number;
    waterEnd?: number;
  }) => void;
  generateAIInvoicesBatch: () => { count: number; totalSum: number };
  payInvoice: (invoiceId: string, prepaidMonths?: number) => void;
  confirmInvoicePayment: (invoiceId: string) => void;
  verifyPaymentByHost: (invoiceId: string) => void;

  // Actions - Smart Security & Alarms
  toggleMainGate: (targetState?: 'locked' | 'unlocked') => void;
  updateMainGateSchedule: (enabled: boolean, lockTime: string, unlockTime: string) => void;
  changeMainGatePIN: (newPin: string) => void;
  toggleRoomDoor: (roomId: string) => void;
  changeRoomDoorPIN: (roomId: string, newPin: string) => void;
  triggerEmergencyAlarm: (reason: string) => Promise<void>;
  dismissEmergencyAlarm: () => Promise<void>;

  // Actions - Issues & Tickets
  createIssue: (data: {
    category: IssueTicket['category'];
    title: string;
    description: string;
    urgency: IssueTicket['urgency'];
    photos?: string[];
  }) => void;
  updateIssueStatus: (issueId: string, status: IssueTicket['status'], landlordNote?: string) => void;

  // Actions - Admin & Account
  updateFeatureFlags: (flags: Partial<SystemFeatureFlags>, targetLandlordId?: string) => Promise<Partial<SystemFeatureFlags>>;
  toggleUserLock: (userId: string) => Promise<void>;
  deleteUser: (userId: string) => Promise<void>;
  deleteAllNonAdminUsers: () => Promise<void>;
  regenerateHostCode: (landlordId?: string) => string;
  submitComplaint: (type: ComplaintReport['type'], title: string, content: string) => void;
  resolveComplaint: (complaintId: string, response: string) => Promise<void>;
  issueLicense: (landlordId: string, plan: SystemLicense['plan'], maxRooms: number) => void;
  updateUserProfile: (updates: Partial<User>) => Promise<void>;
  changePassword: (oldPassword: string, newPassword: string) => Promise<{ success: boolean; message: string }>;
  resetPasswordByEmailAndCccd: (email: string, cccd: string, newPassword: string) => Promise<{ success: boolean; message: string }>;

  // Reset application data
  resetAllData: () => void;
}

const STORAGE_KEY = 'TRO_XANH_LIVE_PROD_V1';

const DEFAULT_EMPTY_USER: User = {
  id: '',
  name: 'Chưa đăng nhập',
  phone: '',
  email: '',
  role: 'tenant',
  avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
  status: 'active',
  joinedAt: new Date().toISOString().split('T')[0],
};

const RentalContext = createContext<RentalContextType | undefined>(undefined);

export const RentalProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<User[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_users`);
    return saved ? JSON.parse(saved) : INITIAL_USERS;
  });

  const [currentUser, setCurrentUser] = useState<User>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_current_user`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.role === 'tenant' && parsed.roomId === 'room_101') {
          return DEFAULT_EMPTY_USER;
        }
        return parsed;
      } catch {
        return DEFAULT_EMPTY_USER;
      }
    }
    return DEFAULT_EMPTY_USER;
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_is_authenticated`);
    return saved !== null ? JSON.parse(saved) : false;
  });

  const [settings, setSettings] = useState<LandlordSettings>(() => {
    const savedUserStr = localStorage.getItem(`${STORAGE_KEY}_current_user`);
    let targetLandlordId = 'main';
    if (savedUserStr) {
      try {
        const u = JSON.parse(savedUserStr);
        if (u.role === 'landlord') {
          targetLandlordId = u.id;
        } else if (u.role === 'tenant' && u.landlordId) {
          targetLandlordId = u.landlordId;
        }
      } catch {
        // ignore
      }
    }
    const saved =
      localStorage.getItem(`${STORAGE_KEY}_settings_${targetLandlordId}`) ||
      localStorage.getItem(`${STORAGE_KEY}_settings`);
    return saved ? JSON.parse(saved) : INITIAL_LANDLORD_SETTINGS;
  });

  const [rooms, setRooms] = useState<Room[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_rooms`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // fallback
      }
    }
    return INITIAL_ROOMS;
  });

  const [contracts, setContracts] = useState<Contract[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_contracts`);
    return saved ? JSON.parse(saved) : INITIAL_CONTRACTS;
  });

  const [invoices, setInvoices] = useState<Invoice[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_invoices`);
    return saved ? JSON.parse(saved) : INITIAL_INVOICES;
  });

  const [issues, setIssues] = useState<IssueTicket[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_issues`);
    return saved ? JSON.parse(saved) : INITIAL_ISSUES;
  });

  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_notifications`);
    return saved ? JSON.parse(saved) : INITIAL_NOTIFICATIONS;
  });

  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_join_requests`);
    return saved ? JSON.parse(saved) : INITIAL_JOIN_REQUESTS;
  });

  const [telemetry, setTelemetry] = useState<Record<string, RealtimeTelemetry>>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_telemetry`);
    return saved ? JSON.parse(saved) : INITIAL_TELEMETRY;
  });

  const [licenses, setLicenses] = useState<SystemLicense[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_licenses`);
    return saved ? JSON.parse(saved) : INITIAL_LICENSES;
  });

  const [complaints, setComplaints] = useState<ComplaintReport[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_complaints`);
    return saved ? JSON.parse(saved) : INITIAL_COMPLAINTS;
  });

  const [securityLogs, setSecurityLogs] = useState<SecurityEventLog[]>(() => {
    const saved = localStorage.getItem(`${STORAGE_KEY}_security_logs`);
    return saved ? JSON.parse(saved) : INITIAL_SECURITY_LOGS;
  });

  // Sync state changes to localStorage cache
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_users`, JSON.stringify(users));
  }, [users]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_current_user`, JSON.stringify(currentUser));
  }, [currentUser]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_is_authenticated`, JSON.stringify(isAuthenticated));
  }, [isAuthenticated]);
  useEffect(() => {
    if (!currentUser) return;
    let targetLandlordId = 'main';
    if (currentUser.role === 'landlord') {
      targetLandlordId = currentUser.id;
    } else if (currentUser.role === 'tenant' && currentUser.landlordId) {
      targetLandlordId = currentUser.landlordId;
    }
    localStorage.setItem(`${STORAGE_KEY}_settings_${targetLandlordId}`, JSON.stringify(settings));
    localStorage.setItem(`${STORAGE_KEY}_settings`, JSON.stringify(settings));
  }, [settings, currentUser]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_rooms`, JSON.stringify(rooms));
  }, [rooms]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_contracts`, JSON.stringify(contracts));
  }, [contracts]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_invoices`, JSON.stringify(invoices));
  }, [invoices]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_issues`, JSON.stringify(issues));
  }, [issues]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_notifications`, JSON.stringify(notifications));
  }, [notifications]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_join_requests`, JSON.stringify(joinRequests));
  }, [joinRequests]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_telemetry`, JSON.stringify(telemetry));
  }, [telemetry]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_licenses`, JSON.stringify(licenses));
  }, [licenses]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_complaints`, JSON.stringify(complaints));
  }, [complaints]);
  useEffect(() => {
    localStorage.setItem(`${STORAGE_KEY}_security_logs`, JSON.stringify(securityLogs));
  }, [securityLogs]);

  // Hydrate ALL collections from Supabase SQL on mount & after login
  const hydrationVersion = useRef(0);
  const hydrateAllFromSupabase = async () => {
    const version = ++hydrationVersion.current;
    if (!isSupabaseConfigured()) return;

    const [
      supaUsers,
      supaRooms,
      supaContracts,
      supaInvoices,
      supaIssues,
      supaNotifs,
      supaJoinReqs,
      supaComplaints,
      supaLicenses,
      supaSecLogs,
      supaTelemetry,
    ] = await Promise.all([
      fetchUsersFromSupabase(),
      fetchRoomsFromSupabase(),
      fetchContractsFromSupabase(),
      fetchInvoicesFromSupabase(),
      fetchIssuesFromSupabase(),
      fetchNotificationsFromSupabase(),
      fetchJoinRequestsFromSupabase(),
      fetchComplaintsFromSupabase(),
      fetchLicensesFromSupabase(),
      fetchSecurityLogsFromSupabase(),
      fetchTelemetryFromSupabase(),
    ]);
    if (version !== hydrationVersion.current) return;

    if (supaUsers) {
      const hasAdmin = supaUsers.some((u) => u.id === 'admin_root' || u.role === 'admin');
      const finalUsers = hasAdmin ? supaUsers : [ADMIN_USER, ...supaUsers];
      setUsers(finalUsers);

      setCurrentUser((curr) => {
        if (!curr || !curr.id) return curr;
        if (curr.role === 'admin' || curr.id === 'admin_root') {
          const match = finalUsers.find((u) => u.id === curr.id);
          return match ? { ...curr, ...match } : curr;
        }
        const match = finalUsers.find((u) => u.id === curr.id);
        if (!match || match.status === 'locked') {
          setIsAuthenticated(false);
          localStorage.removeItem(`${STORAGE_KEY}_current_user`);
          localStorage.setItem(`${STORAGE_KEY}_is_authenticated`, 'false');
          return DEFAULT_EMPTY_USER;
        }
        return match ? { ...curr, ...match } : curr;
      });
    }

    if (supaRooms) setRooms(supaRooms);
    if (supaContracts) setContracts(supaContracts);
    if (supaInvoices) setInvoices(supaInvoices);
    if (supaIssues) setIssues(supaIssues);
    if (supaNotifs) setNotifications(supaNotifs);
    if (supaJoinReqs) setJoinRequests(supaJoinReqs);
    if (supaComplaints) setComplaints(supaComplaints);
    if (supaLicenses) setLicenses(supaLicenses);
    if (supaSecLogs) setSecurityLogs(supaSecLogs);
    if (supaTelemetry) setTelemetry(supaTelemetry);
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    hydrateAllFromSupabase()
      .catch((err) => console.error('Lỗi đồng bộ ban đầu từ Supabase SQL:', err));
  }, [isAuthenticated]);

  // Load landlord-specific settings (including khu_tro & dich_vu) from Supabase SQL
  useEffect(() => {
    if (!isAuthenticated) return;
    let targetLandlordId = 'main';
    if (currentUser.role === 'landlord') {
      targetLandlordId = currentUser.id;
    } else if (currentUser.role === 'tenant') {
      if (currentUser.landlordId) {
        targetLandlordId = currentUser.landlordId;
      } else {
        const pendingReq = joinRequests.find(
          (r) =>
            (r.tenantId === currentUser.id || (currentUser.phone && r.tenantPhone === currentUser.phone)) &&
            r.status === 'pending'
        );
        if (pendingReq && pendingReq.landlordId) {
          targetLandlordId = pendingReq.landlordId;
        }
      }
    }

    const getDefaultHouseName = () => {
      if (currentUser.role === 'landlord') {
        return currentUser.houseName || (currentUser.name ? `Dãy Trọ ${currentUser.name}` : 'Dãy Trọ');
      }
      if (currentUser.role === 'tenant') {
        const targetLandlord = users.find((u) => u.id === targetLandlordId);
        return targetLandlord?.houseName || (targetLandlord?.name ? `Dãy Trọ ${targetLandlord.name}` : 'Dãy Trọ');
      }
      return 'Dãy Trọ';
    };

    const getDefaultHouseAddress = () => {
      if (currentUser.role === 'landlord') {
        return currentUser.houseAddress || '';
      }
      if (currentUser.role === 'tenant') {
        const targetLandlord = users.find((u) => u.id === targetLandlordId);
        return targetLandlord?.houseAddress || '';
      }
      return '';
    };

    const defaultHouseName = getDefaultHouseName();
    const defaultHouseAddress = getDefaultHouseAddress();
    const cached = localStorage.getItem(`${STORAGE_KEY}_settings_${targetLandlordId}`);

    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed.houseName === 'Dãy Trọ Của Tôi' && defaultHouseName !== 'Dãy Trọ Của Tôi') {
          parsed.houseName = defaultHouseName;
        }
        if (!parsed.houseAddress && defaultHouseAddress) {
          parsed.houseAddress = defaultHouseAddress;
        }
        setSettings(parsed);
      } catch {
        // ignore
      }
    } else {
      setSettings({
        ...INITIAL_LANDLORD_SETTINGS,
        landlordId: targetLandlordId === 'main' ? '' : targetLandlordId,
        houseName: defaultHouseName,
        houseAddress: defaultHouseAddress,
      });
    }

    if (isSupabaseConfigured()) {
      fetchSettingsFromSupabase(targetLandlordId).then((supaSettings) => {
        if (supaSettings) {
          const merged: LandlordSettings = {
            ...INITIAL_LANDLORD_SETTINGS,
            ...supaSettings,
            landlordId: targetLandlordId === 'main' ? supaSettings.landlordId : targetLandlordId,
            houseName:
              supaSettings.houseName && supaSettings.houseName !== 'Dãy Trọ Của Tôi'
                ? supaSettings.houseName
                : defaultHouseName,
            houseAddress: supaSettings.houseAddress || defaultHouseAddress,
          };
          setSettings(merged);
          localStorage.setItem(`${STORAGE_KEY}_settings_${targetLandlordId}`, JSON.stringify(merged));
        } else if (targetLandlordId !== 'main') {
          const targetLandlord = users.find((u) => u.id === targetLandlordId);
          const initialWithId: LandlordSettings = {
            ...INITIAL_LANDLORD_SETTINGS,
            landlordId: targetLandlordId,
            hostCode: targetLandlord?.hostCode || generateRandomHostCode(),
            houseName: defaultHouseName,
            houseAddress: defaultHouseAddress,
          };
          setSettings(initialWithId);
          localStorage.setItem(`${STORAGE_KEY}_settings_${targetLandlordId}`, JSON.stringify(initialWithId));
          saveSettingsToSupabase(initialWithId).catch(console.error);
        }
      });
    }
  }, [isAuthenticated, currentUser.id, currentUser.landlordId, currentUser.role, joinRequests.length]);

  // Auto-heal/sync currentUser if tenant request was accepted by landlord or room assigned
  useEffect(() => {
    if (!currentUser || currentUser.role !== 'tenant') return;

    const hasJoinRequestAccepted = joinRequests.some(
      (r) =>
        (r.tenantId === currentUser.id || (currentUser.phone && r.tenantPhone === currentUser.phone)) &&
        r.status === 'accepted'
    );
    if (!currentUser.landlordId && !hasJoinRequestAccepted) {
      return;
    }

    const acceptedReq = joinRequests.find(
      (r) =>
        (r.tenantId === currentUser.id || (currentUser.phone && r.tenantPhone === currentUser.phone)) &&
        r.status === 'accepted'
    );
    const activeContract = contracts.find(
      (c) =>
        (c.tenantId === currentUser.id || (currentUser.phone && c.tenantPhone === currentUser.phone)) &&
        c.status === 'active'
    );
    const tenantRoom = rooms.find(
      (r) =>
        r.currentTenantId === currentUser.id ||
        (currentUser.phone &&
          r.currentTenantName &&
          currentUser.name &&
          r.currentTenantName.trim().toLowerCase() === currentUser.name.trim().toLowerCase()) ||
        (activeContract && (r.id === activeContract.roomId || r.roomNumber === activeContract.roomNumber)) ||
        (currentUser.roomId &&
          currentUser.roomId !== 'Chưa chọn phòng' &&
          currentUser.roomId !== 'Chưa gán phòng' &&
          (r.id === currentUser.roomId || r.roomNumber === currentUser.roomId))
    );

    const hasValidRoomId =
      currentUser.roomId && currentUser.roomId !== 'Chưa chọn phòng' && currentUser.roomId !== 'Chưa gán phòng';

    if ((acceptedReq || activeContract || tenantRoom) && (!hasValidRoomId || !currentUser.landlordId || currentUser.status !== 'active')) {
      const rawRoomId =
        tenantRoom?.id ||
        activeContract?.roomId ||
        (acceptedReq?.roomIdRequested &&
        acceptedReq.roomIdRequested !== 'Chưa chọn phòng' &&
        acceptedReq.roomIdRequested !== 'Chưa gán phòng'
          ? acceptedReq.roomIdRequested
          : undefined);
      const targetRoomId = rawRoomId && rawRoomId !== 'Chưa chọn phòng' && rawRoomId !== 'Chưa gán phòng' ? rawRoomId : undefined;
      const targetLandlordId =
        tenantRoom?.landlordId || activeContract?.landlordId || acceptedReq?.landlordId || settings.landlordId || currentUser.landlordId;

      if (targetRoomId || targetLandlordId) {
        const updated: User = {
          ...currentUser,
          status: 'active',
          landlordId: targetLandlordId || currentUser.landlordId,
          roomId: targetRoomId || currentUser.roomId,
        };
        setCurrentUser(updated);
        if (isSupabaseConfigured()) {
          saveProfileToSupabase(updated).catch(console.error);
        }
      }
    }
  }, [joinRequests, contracts, rooms, currentUser, settings.landlordId]);

  // Notifications filtering for current user
  const userNotifications = notifications.filter((n) => {
    if (currentUser.role === 'admin') return true;
    if (currentUser.role === 'landlord') {
      return n.receiverId === currentUser.id || n.receiverId === 'all' || n.landlordId === currentUser.id;
    }
    if (currentUser.role === 'tenant') {
      return (
        n.receiverId === currentUser.id ||
        (n.receiverId === 'all_tenants' && n.landlordId === currentUser.landlordId) ||
        n.receiverId === 'all'
      );
    }
    return n.receiverId === currentUser.id || n.receiverId === 'all';
  });

  const unreadNotifsCount = userNotifications.filter((n) => !n.isRead).length;

  const markNotificationsRead = async (ids: string[]) => {
    for (let offset = 0; offset < ids.length; offset += 50) {
      const batch = ids.slice(offset, offset + 50);
      if (supabase) {
        const { error } = await supabase.from('thong_bao').update({ is_read: true }).in('id', batch);
        if (error) throw new Error(error.message);
      }
      const read = new Set(batch);
      setNotifications((previous) => previous.map((item) => read.has(item.id) ? { ...item, isRead: true } : item));
    }
  };

  const markNotificationAsRead = (id: string) =>
    markNotificationsRead(userNotifications.filter((item) => item.id === id && !item.isRead).map((item) => item.id));

  const markAllNotificationsAsRead = () =>
    markNotificationsRead(userNotifications.filter((item) => !item.isRead).map((item) => item.id));

  const login = async (
    identifier: string,
    password?: string,
    role?: UserRole
  ): Promise<{ success: boolean; message: string; user?: User; fromSupabase?: boolean }> => {
    const cleanId = identifier.trim().toLowerCase();
    const cleanPhone = identifier.trim().replace(/\s+/g, '');
    const enteredPassword = (password || '').trim();

    // 1. ĐỐI CHIẾU TRỰC TIẾP TRÊN CSDL SUPABASE SQL
    if (isSupabaseConfigured()) {
      const supaResult = await verifyUserWithSupabase(identifier, enteredPassword, role);
      if (supaResult) {
        if (!supaResult.success) {
          return {
            success: false,
            message: supaResult.message,
            fromSupabase: true,
          };
        }

        if (supaResult.user) {
          const verifiedUser = supaResult.user;
          if (verifiedUser.role === 'admin') {
            return { success: false, message: 'Hãy đăng nhập bằng email của admin đã liên kết với Supabase Auth.' };
          }

          setUsers((prev) => {
            const exists = prev.some(
              (u) =>
                u.id === verifiedUser.id ||
                (u.email && verifiedUser.email && u.email.toLowerCase() === verifiedUser.email.toLowerCase())
            );
            if (exists) {
              return prev.map((u) =>
                u.id === verifiedUser.id ||
                (u.email && verifiedUser.email && u.email.toLowerCase() === verifiedUser.email.toLowerCase())
                  ? verifiedUser
                  : u
              );
            }
            return [verifiedUser, ...prev];
          });

          setCurrentUser(verifiedUser);
          setIsAuthenticated(true);

          try {
            confetti({
              particleCount: 50,
              spread: 70,
              origin: { y: 0.65 },
            });
          } catch {
            // ignore
          }

          return {
            success: true,
            message: supaResult.message,
            user: verifiedUser,
            fromSupabase: true,
          };
        }
      }
    }

    if (isSupabaseConfigured()) {
      return { success: false, message: 'Không xác thực được tài khoản trên Supabase. Hãy kiểm tra thông tin và thử lại.' };
    }

    // 2. CHẾ ĐỘ NỘI BỘ (KHI CHƯA CẤU HÌNH SUPABASE URL/KEY)
    const isAdminIdentifier =
      cleanId === 'admin@gmail.com' || cleanId === 'admin' || cleanPhone === '0918889999';

    if (isAdminIdentifier || role === 'admin') {
      if (role && role !== 'admin') {
        return {
          success: false,
          message: 'Tài khoản này là Quản Trị Viên (Admin), không thể đăng nhập với vai trò khác!',
          fromSupabase: false,
        };
      }

      const isPasswordValid = await verifyPassword(enteredPassword, ADMIN_PASSWORD_HASH);
      if (!isPasswordValid) {
        return {
          success: false,
          message: 'Mật khẩu Quản trị viên không chính xác! Vui lòng nhập đúng mật khẩu Quản trị.',
          fromSupabase: false,
        };
      }

      let adminAccount = users.find((u) => u.role === 'admin' || u.email.toLowerCase() === 'admin@gmail.com');
      if (!adminAccount) {
        adminAccount = ADMIN_USER;
        setUsers((prev) => [ADMIN_USER, ...prev.filter((u) => u.id !== 'admin_root')]);
      } else if (adminAccount.id === 'admin_root') {
        adminAccount = { ...adminAccount, email: ADMIN_USER.email, passwordHash: ADMIN_PASSWORD_HASH };
      }

      setCurrentUser(adminAccount);
      setIsAuthenticated(true);

      try {
        confetti({
          particleCount: 60,
          spread: 80,
          origin: { y: 0.6 },
        });
      } catch {
        // ignore
      }

      return {
        success: true,
        message: `Đăng nhập quyền Quản Trị Viên [ADMIN] thành công! Chào mừng ${adminAccount.name}.`,
        user: adminAccount,
        fromSupabase: false,
      };
    }

    const found = users.find((u) => {
      const uPhone = u.phone.replace(/\s+/g, '');
      const uEmail = u.email.toLowerCase();
      const uName = u.name.toLowerCase();
      const uHostCode = u.hostCode?.toLowerCase();

      const matchesIdentifier =
        uPhone === cleanPhone ||
        uEmail === cleanId ||
        uName === cleanId ||
        uName.includes(cleanId) ||
        (uHostCode && uHostCode === cleanId);

      if (role) {
        return matchesIdentifier && u.role === role;
      }
      return matchesIdentifier;
    });

    if (!found) {
      const wrongRoleUser = users.find((u) => {
        const uPhone = u.phone.replace(/\s+/g, '');
        const uEmail = u.email.toLowerCase();
        return uPhone === cleanPhone || uEmail === cleanId;
      });

      if (wrongRoleUser && role && wrongRoleUser.role !== role) {
        return {
          success: false,
          message: `Sai vai trò đăng nhập! Tài khoản này có quyền [${wrongRoleUser.role.toUpperCase()}], không phải [${role.toUpperCase()}].`,
          fromSupabase: false,
        };
      }

      return {
        success: false,
        message: 'Tài khoản không tồn tại trên hệ thống! Vui lòng kiểm tra lại Số điện thoại / Email hoặc chọn Đăng ký mới.',
        fromSupabase: false,
      };
    }

    if (found.status === 'locked') {
      return {
        success: false,
        message: 'Tài khoản của bạn đã bị khóa bởi Quản trị viên hệ thống! Vui lòng liên hệ hỗ trợ.',
        fromSupabase: false,
      };
    }

    if (role && found.role !== role) {
      return {
        success: false,
        message: `Vai trò không khớp! Tài khoản này có quyền [${found.role.toUpperCase()}].`,
        fromSupabase: false,
      };
    }

    if (found.passwordHash) {
      const isMatch = await verifyPassword(enteredPassword, found.passwordHash);
      if (!isMatch) {
        return {
          success: false,
          message: 'Mật khẩu đăng nhập không chính xác! Vui lòng thử lại.',
          fromSupabase: false,
        };
      }
    }

    setCurrentUser(found);
    setIsAuthenticated(true);

    try {
      confetti({
        particleCount: 40,
        spread: 60,
        origin: { y: 0.7 },
      });
    } catch {
      // ignore
    }

    return {
      success: true,
      message: `Đăng nhập thành công với vai trò [${found.role.toUpperCase()}]! Chào mừng ${found.name}.`,
      user: found,
      fromSupabase: false,
    };
  };

  const registerUser = async (userData: {
    name: string;
    phone: string;
    password?: string;
    email?: string;
    idCard?: string;
    role: UserRole;
    houseName?: string;
    houseAddress?: string;
  }): Promise<{ success: boolean; message: string; user?: User }> => {
    const cleanPhone = userData.phone.trim().replace(/\s+/g, '');
    const cleanEmail = (userData.email || '').trim().toLowerCase();

    const existing = users.find(
      (u) =>
        u.phone.replace(/\s+/g, '') === cleanPhone ||
        (cleanEmail && u.email && u.email.toLowerCase() === cleanEmail)
    );
    if (existing) {
      return {
        success: false,
        message: 'Số điện thoại hoặc Email này đã được đăng ký tài khoản! Vui lòng đăng nhập.',
      };
    }

    const newId = `user_${userData.role}_${Date.now()}`;
    const generatedHostCode = userData.role === 'landlord' ? generateRandomHostCode() : undefined;

    let pwHash: string | undefined = undefined;
    if (userData.password && userData.password.trim()) {
      pwHash = await hashPassword(userData.password.trim());
    }

    const landlordHouseName =
      userData.role === 'landlord'
        ? userData.houseName?.trim() || `Dãy Trọ ${userData.name.trim()}`
        : undefined;
    const landlordHouseAddress =
      userData.role === 'landlord' ? userData.houseAddress?.trim() || '' : undefined;

    const newUser: User = {
      id: newId,
      name: userData.name.trim(),
      phone: cleanPhone,
      email: cleanEmail || `${cleanPhone}@troxanh.vn`,
      idCard: userData.idCard?.trim() || '',
      role: userData.role,
      avatar:
        userData.role === 'landlord'
          ? 'https://images.unsplash.com/photo-1560250097-0b93528c311a?w=150&auto=format&fit=crop&q=80'
          : 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
      status: 'active',
      joinedAt: new Date().toISOString().split('T')[0],
      hostCode: generatedHostCode,
      houseName: landlordHouseName,
      houseAddress: landlordHouseAddress,
      licenseTier: userData.role === 'landlord' ? 'pro' : undefined,
      passwordHash: pwHash,
    };

    setUsers((prev) => [newUser, ...prev]);

    // Lưu tuần tự vào Supabase SQL: tạo chu_tro/nguoi_thue/profiles TRƯỚC rồi mới tạo khu_tro & cai_dat_he_thong
    if (isSupabaseConfigured()) {
      await saveProfileToSupabase(newUser);
    }

    if (userData.role === 'landlord') {
      const newSettings: LandlordSettings = {
        ...INITIAL_LANDLORD_SETTINGS,
        landlordId: newId,
        houseName: landlordHouseName || `Dãy Trọ ${userData.name.trim()}`,
        houseAddress: landlordHouseAddress || '',
        hostCode: generatedHostCode || generateRandomHostCode(),
      };
      setSettings(newSettings);
      localStorage.setItem(`${STORAGE_KEY}_settings_${newId}`, JSON.stringify(newSettings));
      if (isSupabaseConfigured()) {
        await saveClusterToSupabase(newId, newSettings.houseName, newSettings.houseAddress);
        await saveSettingsToSupabase(newSettings);
      }
    }

    setCurrentUser(newUser);
    setIsAuthenticated(true);

    try {
      confetti({
        particleCount: 70,
        spread: 80,
        origin: { y: 0.6 },
      });
    } catch {
      // ignore
    }

    return {
      success: true,
      message: 'Đăng ký tài khoản thành công! Bạn đã được đăng nhập tự động.',
      user: newUser,
    };
  };

  const logout = () => {
    void supabase?.auth.signOut({ scope: 'local' });
    setIsAuthenticated(false);
    setCurrentUser(DEFAULT_EMPTY_USER);
    localStorage.removeItem(`${STORAGE_KEY}_current_user`);
    localStorage.setItem(`${STORAGE_KEY}_is_authenticated`, 'false');
  };

  // Watcher: Tự động ngắt phiên đăng nhập nếu tài khoản bị Admin xóa
  useEffect(() => {
    if (isAuthenticated && currentUser.id && currentUser.role !== 'admin' && currentUser.id !== 'admin_root') {
      if (users.length > 0) {
        const stillExists = users.some((u) => u.id === currentUser.id);
        if (!stillExists) {
          setIsAuthenticated(false);
          setCurrentUser(DEFAULT_EMPTY_USER);
          localStorage.removeItem(`${STORAGE_KEY}_current_user`);
          localStorage.setItem(`${STORAGE_KEY}_is_authenticated`, 'false');
          window.alert('Tài khoản của bạn đã bị Quản trị viên xóa khỏi hệ thống. Bạn đã bị đăng xuất.');
        }
      }
    }
  }, [users, currentUser.id, currentUser.role, isAuthenticated]);

  // Bộ đếm tự động đồng bộ Google Sheet mỗi 5 phút nếu chủ trọ bật đồng bộ
  useEffect(() => {
    if (!isAuthenticated || currentUser.role !== 'landlord') return;
    if (!settings.googleSheetWebhookUrl || settings.googleSheetSyncEnabled === false) return;

    const interval = setInterval(() => {
      syncAllTenantsToGoogleSheet();
    }, 5 * 60 * 1000);

    return () => clearInterval(interval);
  }, [isAuthenticated, currentUser.role, settings.googleSheetWebhookUrl, settings.googleSheetSyncEnabled]);

  const switchUserById = () => {
    console.warn('Chuyển đổi tài khoản trực tiếp bị vô hiệu hóa vì lý do bảo mật. Vui lòng đăng xuất và đăng nhập lại bằng mật khẩu.');
  };

  const switchRoleQuick = () => {
    console.warn('Chuyển đổi vai trò tùy ý bị vô hiệu hóa vì lý do bảo mật. Quyền hạn được kiểm soát nghiêm ngặt theo CSDL.');
  };

  // 1. Submit host code (Tenant -> Landlord)
  const submitHostCode = (code: string, tenantId: string, requestedRoomId?: string) => {
    const cleanCode = code.trim().toUpperCase();

    const targetLandlord =
      users.find(
        (u) => u.role === 'landlord' && u.hostCode && u.hostCode.trim().toUpperCase() === cleanCode
      ) ||
      (settings.hostCode && settings.hostCode.trim().toUpperCase() === cleanCode
        ? users.find((u) => u.id === settings.landlordId) || (currentUser.role === 'landlord' ? currentUser : undefined)
        : undefined);

    if (!targetLandlord) {
      return {
        success: false,
        message: 'Mã chủ trọ không tồn tại hoặc không hợp lệ! Vui lòng kiểm tra lại mã do chủ nhà trọ cung cấp.',
      };
    }

    const tenant = users.find((u) => u.id === tenantId);
    if (!tenant) return { success: false, message: 'Không tìm thấy người dùng' };

    const targetLandlordId = targetLandlord.id;
    const targetLandlordName = targetLandlord.name;

    const existing = joinRequests.find(
      (r) => r.tenantId === tenantId && r.landlordId === targetLandlordId && r.status === 'pending'
    );
    if (existing) {
      return { success: true, message: 'Bạn đã gửi yêu cầu gia nhập trước đó. Vui lòng chờ chủ trọ duyệt!' };
    }

    const newRequest: JoinRequest = {
      id: `join_${Date.now()}`,
      tenantId: tenant.id,
      tenantName: tenant.name,
      tenantPhone: tenant.phone,
      tenantIdCard: tenant.idCard || '',
      tenantEmail: tenant.email,
      hostCodeInput: cleanCode,
      landlordId: targetLandlordId,
      roomIdRequested: requestedRoomId || 'Chưa chọn phòng',
      status: 'pending',
      createdAt: new Date().toLocaleString('vi-VN'),
    };

    setJoinRequests((prev) => [newRequest, ...prev]);
    saveJoinRequestToSupabase(newRequest);

    const newNotif: AppNotification = {
      id: `notif_${Date.now()}`,
      senderId: tenant.id,
      senderName: tenant.name,
      receiverId: targetLandlordId,
      landlordId: targetLandlordId,
      type: 'tenant_join_request',
      title: 'Đơn xin thuê trọ mới',
      message: `Khách thuê ${tenant.name} (${tenant.phone}) vừa nhập đúng mã chủ trọ và gửi yêu cầu thuê phòng.`,
      timestamp: 'Vừa xong',
      isRead: false,
      priority: 'high',
    };
    setNotifications((prev) => [newNotif, ...prev]);
    saveNotificationToSupabase(newNotif);

    return {
      success: true,
      message: `Đã gửi yêu cầu kết nối tới Chủ trọ ${targetLandlordName}. Đang chờ chủ nhà xác nhận duyệt.`,
    };
  };

  // Google Sheet Webhook Sync Dispatcher (giữ nguyên luồng & payload tương thích Apps Script)
  const syncToGoogleSheet = async (
    action: 'ADD' | 'DELETE' | 'UPDATE' | 'sync_all' | 'new_contract',
    tenantData?: {
      id?: string;
      roomNumber?: string;
      tenantName?: string;
      name?: string;
      phone?: string;
      identityCard?: string;
      idCard?: string;
      startDate?: string;
      endDate?: string;
      monthlyRent?: number;
      price?: number;
      depositAmount?: number;
      deposit?: number;
      status?: string;
    },
    allTenantsData?: Array<{
      roomNumber: string;
      tenantName: string;
      phone: string;
      identityCard: string;
      startDate: string;
      endDate: string;
      price: number;
      deposit: number;
      status: string;
    }>
  ): Promise<{ success: boolean; message: string }> => {
    const webhookUrl = settings.googleSheetWebhookUrl;
    if (!webhookUrl || !webhookUrl.trim()) {
      return { success: false, message: 'Chưa cấu hình Google Apps Script Webhook URL trong Cài đặt' };
    }

    if (settings.googleSheetSyncEnabled === false && action !== 'UPDATE' && action !== 'sync_all') {
      return { success: false, message: 'Tính năng đồng bộ Google Sheet đang tắt trong cài đặt' };
    }

    try {
      const payload: Record<string, unknown> = {
        action,
        timestamp: new Date().toISOString(),
      };

      if (action === 'sync_all' && allTenantsData) {
        payload.data = allTenantsData;
        payload.tenants = allTenantsData;
      } else if (tenantData) {
        payload.tenant = tenantData;
        payload.data = {
          roomNumber: tenantData.roomNumber || '',
          tenantName: tenantData.tenantName || tenantData.name || '',
          phone: tenantData.phone || '',
          identityCard: tenantData.identityCard || tenantData.idCard || '',
          startDate: tenantData.startDate || '',
          endDate: tenantData.endDate || 'Vô thời hạn',
          price: tenantData.price || tenantData.monthlyRent || 0,
          deposit: tenantData.deposit || tenantData.depositAmount || 0,
          status: tenantData.status || 'Đang thuê',
        };
      }

      const jsonString = JSON.stringify(payload);

      await fetch(webhookUrl.trim(), {
        method: 'POST',
        mode: 'no-cors',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: jsonString,
      });

      const nowTime = new Date().toLocaleString('vi-VN');
      const targetLandlordId = currentUser.role === 'landlord' ? currentUser.id : (settings.landlordId || 'main');
      const updatedSettings: LandlordSettings = {
        ...settings,
        landlordId: targetLandlordId,
        googleSheetLastSync: nowTime,
      };
      setSettings(updatedSettings);
      localStorage.setItem(`${STORAGE_KEY}_settings_${targetLandlordId}`, JSON.stringify(updatedSettings));
      saveSettingsToSupabase(updatedSettings);

      return {
        success: true,
        message:
          action === 'ADD' || action === 'new_contract'
            ? `Đã đồng bộ thông tin khách ${tenantData?.name || tenantData?.tenantName || tenantData?.id} sang Google Sheet`
            : action === 'sync_all'
            ? `Đã đồng bộ toàn bộ ${allTenantsData?.length || 0} khách sang Google Sheet!`
            : `Đã gửi lệnh xóa khách ${tenantData?.phone || tenantData?.roomNumber || tenantData?.id} khỏi Google Sheet`,
      };
    } catch (error) {
      console.error('Lỗi khi gửi webhook sang Google Sheet:', error);
      return {
        success: false,
        message: 'Không thể kết nối đến Google Apps Script. Vui lòng kiểm tra lại URL.',
      };
    }
  };

  // Sync all active tenants of current landlord to Google Sheet in batch
  const syncAllTenantsToGoogleSheet = async (): Promise<{ success: boolean; count: number; message: string }> => {
    const targetLandlordId = currentUser.role === 'landlord' ? currentUser.id : settings.landlordId;
    const landlordRooms = targetLandlordId ? rooms.filter((r) => r.landlordId === targetLandlordId) : rooms;
    const landlordContracts = targetLandlordId ? contracts.filter((c) => c.landlordId === targetLandlordId) : contracts;
    const landlordTenants = targetLandlordId
      ? users.filter((u) => u.role === 'tenant' && u.landlordId === targetLandlordId)
      : users.filter((u) => u.role === 'tenant');

    const tenantMap = new Map<
      string,
      {
        roomNumber: string;
        tenantName: string;
        phone: string;
        identityCard: string;
        startDate: string;
        endDate: string;
        price: number;
        deposit: number;
        status: string;
      }
    >();

    landlordRooms.forEach((r) => {
      if (r.status === 'occupied' && (r.currentTenantName || r.currentTenantPhone || r.currentTenantId)) {
        const matchingContract = landlordContracts.find((c) => c.roomId === r.id && c.status === 'active');
        const matchingUser = users.find(
          (u) => u.id === r.currentTenantId || (r.currentTenantPhone && u.phone === r.currentTenantPhone)
        );
        const key = r.currentTenantId || matchingUser?.id || r.currentTenantPhone || r.roomNumber;
        tenantMap.set(key, {
          roomNumber: r.roomNumber,
          tenantName: r.currentTenantName || matchingUser?.name || matchingContract?.tenantName || 'Khách thuê',
          phone: r.currentTenantPhone || matchingUser?.phone || matchingContract?.tenantPhone || '---',
          identityCard: matchingUser?.idCard || matchingContract?.tenantIdCard || '---',
          startDate: matchingContract?.startDate || new Date().toISOString().split('T')[0],
          endDate: matchingContract?.endDate || 'Vô thời hạn',
          price: matchingContract?.monthlyRent || r.basePrice || 0,
          deposit: matchingContract?.depositAmount || r.basePrice || 0,
          status: 'Đang thuê',
        });
      }
    });

    landlordContracts.forEach((c) => {
      if (c.status === 'active') {
        const key = c.tenantId || c.tenantPhone || c.roomNumber;
        if (!tenantMap.has(key)) {
          tenantMap.set(key, {
            roomNumber: c.roomNumber,
            tenantName: c.tenantName,
            phone: c.tenantPhone || '---',
            identityCard: c.tenantIdCard || '---',
            startDate: c.startDate,
            endDate: c.endDate || 'Vô thời hạn',
            price: c.monthlyRent || 0,
            deposit: c.depositAmount || 0,
            status: 'Đang thuê',
          });
        }
      }
    });

    landlordTenants
      .filter((u) => u.roomId)
      .forEach((u) => {
        const key = u.id || u.phone;
        if (!tenantMap.has(key)) {
          const room = landlordRooms.find((r) => r.id === u.roomId);
          tenantMap.set(key, {
            roomNumber: room?.roomNumber || 'Phòng ?',
            tenantName: u.name,
            phone: u.phone,
            identityCard: u.idCard || '---',
            startDate: new Date().toISOString().split('T')[0],
            endDate: 'Vô thời hạn',
            price: room?.basePrice || 0,
            deposit: room?.basePrice || 0,
            status: 'Đang thuê',
          });
        }
      });

    const tenantsDataList = Array.from(tenantMap.values());

    if (tenantsDataList.length === 0) {
      return { success: true, count: 0, message: 'Hiện chưa có khách nào đang thuê phòng để đồng bộ.' };
    }

    const result = await syncToGoogleSheet('sync_all', undefined, tenantsDataList);

    return {
      success: result.success,
      count: tenantsDataList.length,
      message: result.success
        ? `Đã đồng bộ thành công ${tenantsDataList.length} khách thuê sang Google Sheet!`
        : result.message,
    };
  };

  const testGoogleSheetConnection = async (testUrl?: string): Promise<{ success: boolean; message: string }> => {
    const url = testUrl || settings.googleSheetWebhookUrl;
    if (!url || !url.trim()) {
      return {
        success: false,
        message: 'Chưa cấu hình URL Webhook. Vui lòng nhập link Apps Script trước khi kiểm tra.',
      };
    }
    try {
      await fetch(url.trim(), {
        method: 'POST',
        mode: 'no-cors',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify({
          action: 'ADD',
          tenant: {
            id: `test_${Date.now()}`,
            roomNumber: 'Phòng TEST',
            name: 'Khách Thử Nghiệm (Quản lí nhà trọ)',
            phone: '0909000888',
            idCard: '079201009182',
            startDate: new Date().toISOString().split('T')[0],
            monthlyRent: 3500000,
            depositAmount: 3500000,
          },
          data: {
            roomNumber: 'Phòng TEST',
            tenantName: 'Khách Thử Nghiệm (Quản lí nhà trọ)',
            phone: '0909000888',
            identityCard: '079201009182',
            startDate: new Date().toISOString().split('T')[0],
            endDate: '12 tháng',
            price: 3500000,
            deposit: 3500000,
            status: 'Đang thuê',
          },
          timestamp: new Date().toISOString(),
        }),
      });

      const nowTime = new Date().toLocaleString('vi-VN');
      const targetLandlordId = currentUser.role === 'landlord' ? currentUser.id : (settings.landlordId || 'main');
      const updatedSettings: LandlordSettings = {
        ...settings,
        landlordId: targetLandlordId,
        googleSheetLastSync: nowTime,
      };
      setSettings(updatedSettings);
      localStorage.setItem(`${STORAGE_KEY}_settings_${targetLandlordId}`, JSON.stringify(updatedSettings));
      saveSettingsToSupabase(updatedSettings);

      return {
        success: true,
        message: 'Gửi dữ liệu kiểm tra thành công! Vui lòng kiểm tra Google Sheet của bạn xem đã nhận được dòng mới chưa.',
      };
    } catch (err) {
      return {
        success: false,
        message: `Lỗi kết nối: ${String(err)}`,
      };
    }
  };

  const updateGoogleSheetSettings = (webhookUrl: string, enabled: boolean) => {
    const targetLandlordId = currentUser.role === 'landlord' ? currentUser.id : (settings.landlordId || 'main');
    const updatedSettings: LandlordSettings = {
      ...settings,
      googleSheetWebhookUrl: webhookUrl.trim(),
      googleSheetSyncEnabled: enabled,
      landlordId: targetLandlordId,
    };
    setSettings(updatedSettings);
    localStorage.setItem(`${STORAGE_KEY}_settings_${targetLandlordId}`, JSON.stringify(updatedSettings));
    saveSettingsToSupabase(updatedSettings);
  };

  const getLandlordName = () => {
    if (currentUser.role === 'landlord' && currentUser.name) {
      return currentUser.name;
    }
    const landlordUser = users.find((u) => u.role === 'landlord' || u.id === settings.landlordId);
    if (landlordUser?.name) {
      return landlordUser.name;
    }
    if (settings.accountName) {
      return settings.accountName;
    }
    return 'Chủ trọ';
  };

  const updateContract = (contractId: string, updates: Partial<Contract>) => {
    setContracts((prev) =>
      prev.map((c) => {
        if (c.id === contractId) {
          const updated = { ...c, ...updates };
          saveContractToSupabase(updated);
          return updated;
        }
        return c;
      })
    );
  };

  const createContractCustom = (contract: Omit<Contract, 'id' | 'contractCode' | 'signedAt'>) => {
    const newContract: Contract = {
      ...contract,
      id: `contract_${Date.now()}`,
      contractCode: `HĐ-${new Date().getFullYear()}/${contract.roomNumber.replace(/\s+/g, '')}`,
      signedAt: new Date().toLocaleString('vi-VN'),
    };
    setContracts((prev) => [newContract, ...prev]);
    saveContractToSupabase(newContract);

    syncToGoogleSheet('new_contract', {
      id: contract.tenantId || contract.tenantPhone,
      roomNumber: contract.roomNumber,
      name: contract.tenantName,
      tenantName: contract.tenantName,
      phone: contract.tenantPhone,
      idCard: contract.tenantIdCard,
      identityCard: contract.tenantIdCard,
      startDate: contract.startDate,
      endDate: contract.endDate,
      monthlyRent: contract.monthlyRent,
      price: contract.monthlyRent,
      depositAmount: contract.depositAmount,
      deposit: contract.depositAmount,
      status: 'Đang thuê',
    });
  };

  const deleteContract = (contractId: string) => {
    const targetContract = contracts.find((c) => c.id === contractId);
    if (targetContract) {
      const { tenantId, roomId } = targetContract;
      const tenant = tenantId ? users.find((u) => u.id === tenantId) : undefined;
      const targetRoom = roomId ? rooms.find((r) => r.id === roomId) : undefined;

      if (tenant) {
        const updatedTenant: User = {
          ...tenant,
          roomId: undefined,
          landlordId: undefined,
          status: 'pending_approval',
        };
        saveProfileToSupabase(updatedTenant);
        setUsers((prev) => prev.map((u) => (u.id === tenantId ? updatedTenant : u)));
        syncToGoogleSheet('DELETE', {
          id: tenant.phone || tenantId,
          phone: tenant.phone,
          roomNumber: targetRoom?.roomNumber || targetContract.roomNumber,
        });
      }

      if (targetRoom && targetRoom.currentTenantId === tenantId) {
        const updatedRoom: Room = {
          ...targetRoom,
          status: 'available',
          currentTenantId: undefined,
          currentTenantName: undefined,
          currentTenantPhone: undefined,
        };
        saveRoomToSupabase(
          updatedRoom,
          targetRoom.landlordId,
          settings.houseName,
          settings.houseAddress
        );
        setRooms((prev) => prev.map((r) => (r.id === roomId ? updatedRoom : r)));
      }

      addSecurityLog({
        roomId: roomId || undefined,
        targetType: 'room_door',
        targetLabel: targetRoom ? targetRoom.roomNumber : roomId ? `Phòng ${roomId}` : 'Hợp đồng',
        action: 'admin_override',
        performedBy: currentUser ? currentUser.name : 'Chủ trọ',
        role: currentUser ? currentUser.role : 'landlord',
        success: true,
        note: `Đã hủy liên kết khách thuê và giải phóng phòng do chủ trọ xóa hợp đồng điện tử.`,
      });
    }

    setContracts((prev) => prev.filter((c) => c.id !== contractId));
    deleteContractFromSupabase(contractId);
  };

  // 2. Landlord approves join request
  const approveJoinRequest = (requestId: string, targetRoomId: string) => {
    const req = joinRequests.find((r) => r.id === requestId);
    if (!req) return;

    const targetLandlordId = req.landlordId || settings.landlordId || currentUser.id;
    let targetRoom = rooms.find(
      (r) => r.id === targetRoomId || r.roomNumber === targetRoomId || r.roomNumber === `Phòng ${targetRoomId}`
    );

    if (
      targetRoom &&
      targetRoom.status === 'occupied' &&
      targetRoom.currentTenantId &&
      targetRoom.currentTenantId !== req.tenantId
    ) {
      window.alert(
        `Phòng ${targetRoom.roomNumber} hiện đã có người ở (${targetRoom.currentTenantName || 'Khách thuê'}). Không thể cho thuê phòng trùng!`
      );
      return;
    }

    if (!targetRoom) {
      const displayNum = targetRoomId.startsWith('Phòng')
        ? targetRoomId
        : `Phòng ${targetRoomId.replace(/^room_/, '')}`;

      targetRoom = {
        id: `room_${Date.now()}`,
        landlordId: targetLandlordId,
        roomNumber: displayNum.trim() || 'Phòng 101',
        floor: 1,
        areaM2: 25,
        basePrice: 2500000,
        amenities: ['Điều hòa', 'Wifi'],
        status: 'occupied',
        securityStatus: 'secure',
        electricityMeterStart: 0,
        waterMeterStart: 0,
        currentTenantId: req.tenantId,
        currentTenantName: req.tenantName,
        currentTenantPhone: req.tenantPhone,
      };

      setRooms((prev) => [...prev, targetRoom!]);
    } else {
      targetRoom = {
        ...targetRoom,
        status: 'occupied',
        currentTenantId: req.tenantId,
        currentTenantName: req.tenantName,
        currentTenantPhone: req.tenantPhone,
      };
      setRooms((prev) => prev.map((rm) => (rm.id === targetRoom!.id ? targetRoom! : rm)));
    }
    saveRoomToSupabase(targetRoom, targetLandlordId, settings.houseName, settings.houseAddress);

    const updatedRequest: JoinRequest = { ...req, status: 'accepted', roomIdRequested: targetRoom.id };
    saveJoinRequestToSupabase(updatedRequest);
    setJoinRequests((prev) => prev.map((r) => (r.id === requestId ? updatedRequest : r)));

    const existingTenantUser = users.find((u) => u.id === req.tenantId);
    const updatedTenantUser: User = existingTenantUser
      ? {
          ...existingTenantUser,
          status: 'active',
          landlordId: targetLandlordId,
          roomId: targetRoom.id,
        }
      : {
          id: req.tenantId,
          name: req.tenantName,
          phone: req.tenantPhone,
          email: req.tenantEmail,
          idCard: req.tenantIdCard,
          role: 'tenant',
          avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
          status: 'active',
          landlordId: targetLandlordId,
          roomId: targetRoom.id,
          joinedAt: new Date().toISOString().split('T')[0],
        };

    saveProfileToSupabase(updatedTenantUser);
    setUsers((prev) => {
      const exists = prev.some((u) => u.id === req.tenantId);
      return exists ? prev.map((u) => (u.id === req.tenantId ? updatedTenantUser : u)) : [updatedTenantUser, ...prev];
    });

    const landlordDisplayName = getLandlordName();
    const newContract: Contract = {
      id: `contract_${Date.now()}`,
      contractCode: `HĐ-${new Date().getFullYear()}/${targetRoom.roomNumber.replace(/\s+/g, '')}`,
      tenantId: req.tenantId,
      tenantName: req.tenantName,
      tenantPhone: req.tenantPhone,
      tenantIdCard: req.tenantIdCard,
      landlordId: targetLandlordId,
      landlordName: landlordDisplayName,
      roomId: targetRoom.id,
      roomNumber: targetRoom.roomNumber,
      startDate: new Date().toISOString().split('T')[0],
      endDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      depositAmount: targetRoom.basePrice,
      monthlyRent: targetRoom.basePrice,
      prepaidMonthsRemaining: 0,
      terms: [
        'Người thuê đóng tiền phòng đúng hạn từ mùng 1 đến mùng 5 hàng tháng.',
        'Sử dụng điện nước an toàn, tuân thủ an ninh trật tự dãy trọ.',
        'Mọi hỏng hóc thiết bị báo ngay trên hệ thống để được hỗ trợ sửa chữa.',
      ],
      status: 'active',
      signedAt: new Date().toLocaleString('vi-VN'),
    };
    saveContractToSupabase(newContract);
    setContracts((prev) => [newContract, ...prev]);

    syncToGoogleSheet('ADD', {
      id: req.tenantId,
      roomNumber: targetRoom.roomNumber,
      name: req.tenantName,
      phone: req.tenantPhone,
      idCard: req.tenantIdCard,
      startDate: new Date().toISOString().split('T')[0],
      monthlyRent: targetRoom.basePrice,
      depositAmount: targetRoom.basePrice,
    });

    if (!telemetry[targetRoom.id]) {
      const roomTelem: RealtimeTelemetry = {
        roomId: targetRoom.id,
        currentKwh: targetRoom.electricityMeterStart || 0,
        currentWaterM3: targetRoom.waterMeterStart || 0,
        voltage: 220.0,
        currentAmps: 0,
        powerWatts: 0,
        waterFlowRateLpm: 0,
        lastTelemetryPing: 'Khởi tạo',
        dailyKwhTrend: [],
        dailyWaterTrend: [],
        aiAnomalyFlag: false,
      };
      setTelemetry((prev) => ({ ...prev, [targetRoom!.id]: roomTelem }));
      saveTelemetryToSupabase(roomTelem, landlordDisplayName);
    }

    const welcomeNotif: AppNotification = {
      id: `notif_${Date.now()}`,
      senderId: targetLandlordId,
      senderName: `Chủ trọ ${landlordDisplayName}`,
      receiverId: req.tenantId,
      landlordId: targetLandlordId,
      type: 'general',
      title: 'Chào mừng gia nhập dãy trọ!',
      message: `Chủ trọ đã phê duyệt đơn thuê phòng. Bạn hiện là khách thuê chính thức tại ${targetRoom.roomNumber} - ${settings.houseName}. Chúc bạn có thời gian lưu trú an tâm và thoải mái!`,
      timestamp: 'Vừa xong',
      isRead: false,
      priority: 'high',
    };
    saveNotificationToSupabase(welcomeNotif);
    setNotifications((prev) => [welcomeNotif, ...prev]);

    if (currentUser.id === req.tenantId) {
      setCurrentUser(updatedTenantUser);
    }
  };

  const rejectJoinRequest = (requestId: string) => {
    const req = joinRequests.find((r) => r.id === requestId);
    if (req) {
      saveJoinRequestToSupabase({ ...req, status: 'rejected' });
    }
    setJoinRequests((prev) => prev.map((r) => (r.id === requestId ? { ...r, status: 'rejected' } : r)));
  };

  // 3. Remove/Checkout tenant
  const removeTenantFromRoom = (roomId: string, tenantId: string) => {
    const targetRoom = rooms.find((r) => r.id === roomId);
    if (targetRoom) {
      const vacatedRoom: Room = {
        ...targetRoom,
        status: 'available',
        currentTenantId: undefined,
        currentTenantName: undefined,
        currentTenantPhone: undefined,
      };
      saveRoomToSupabase(vacatedRoom, targetRoom.landlordId, settings.houseName, settings.houseAddress);
    }

    setRooms((prev) =>
      prev.map((r) =>
        r.id === roomId
          ? {
              ...r,
              status: 'available',
              currentTenantId: undefined,
              currentTenantName: undefined,
              currentTenantPhone: undefined,
            }
          : r
      )
    );

    const targetContract = contracts.find((c) => c.roomId === roomId && c.tenantId === tenantId);
    if (targetContract) {
      saveContractToSupabase({ ...targetContract, status: 'terminated' });
    }

    setContracts((prev) =>
      prev.map((c) => (c.roomId === roomId && c.tenantId === tenantId ? { ...c, status: 'terminated' } : c))
    );

    const targetUser = users.find((u) => u.id === tenantId);
    if (targetUser) {
      const updatedUser: User = {
        ...targetUser,
        roomId: undefined,
        landlordId: undefined,
        status: 'pending_approval',
      };
      saveProfileToSupabase(updatedUser);
    }

    setUsers((prev) =>
      prev.map((u) =>
        u.id === tenantId ? { ...u, roomId: undefined, landlordId: undefined, status: 'pending_approval' } : u
      )
    );

    syncToGoogleSheet('DELETE', {
      id: targetUser?.phone || tenantId,
      phone: targetUser?.phone,
      roomNumber: targetRoom?.roomNumber,
    });

    addSecurityLog({
      roomId,
      targetType: 'room_door',
      targetLabel: targetRoom ? targetRoom.roomNumber : `Phòng ${roomId}`,
      action: 'admin_override',
      performedBy: currentUser.name,
      role: currentUser.role,
      success: true,
      note: `Chủ trọ đã thanh lý hợp đồng và bàn giao lại phòng.`,
    });
  };

  const checkoutTenant = (tenantId: string) => {
    const tenant = users.find((u) => u.id === tenantId);
    if (tenant && tenant.roomId) {
      removeTenantFromRoom(tenant.roomId, tenantId);
    } else {
      if (tenant) {
        const updatedUser: User = {
          ...tenant,
          roomId: undefined,
          landlordId: undefined,
          status: 'pending_approval',
        };
        saveProfileToSupabase(updatedUser);
      }
      setUsers((prev) =>
        prev.map((u) =>
          u.id === tenantId ? { ...u, roomId: undefined, landlordId: undefined, status: 'pending_approval' } : u
        )
      );
      syncToGoogleSheet('DELETE', {
        id: tenant?.phone || tenantId,
        phone: tenant?.phone,
      });
    }
  };

  // 4. Room operations & Utility Meter Recording
  const addRoom = async (
    roomData: Omit<Room, 'id' | 'landlordId' | 'doorLockState' | 'securityStatus'>,
    newRoomId = `room_${Date.now()}`,
  ) => {
    const targetLandlordId = currentUser.role === 'landlord' ? currentUser.id : (settings.landlordId || 'main');
    const newRoom: Room = {
      ...roomData,
      id: newRoomId,
      landlordId: targetLandlordId,
      securityStatus: 'secure',
    };
    const save = saveRoomToSupabase(newRoom, targetLandlordId, settings.houseName, settings.houseAddress);
    if (newRoom.imageUrls?.length && !(await save)) return false;
    setRooms((prev) => [...prev, newRoom]);

    const newTelemItem: RealtimeTelemetry = {
      roomId: newRoomId,
      currentKwh: roomData.electricityMeterStart || 0,
      currentWaterM3: roomData.waterMeterStart || 0,
      voltage: 0,
      currentAmps: 0,
      powerWatts: 0,
      waterFlowRateLpm: 0,
      lastTelemetryPing: 'Khởi tạo',
      dailyKwhTrend: [],
      dailyWaterTrend: [],
      aiAnomalyFlag: false,
    };
    setTelemetry((prev) => ({ ...prev, [newRoomId]: newTelemItem }));
    saveTelemetryToSupabase(newTelemItem, currentUser.name);
    return true;
  };

  const updateRoom = async (roomId: string, updates: Partial<Room>) => {
    const rm = rooms.find((r) => r.id === roomId);
    if (!rm || (currentUser.role === 'landlord' && rm.landlordId !== currentUser.id)) return false;
    const targetLandlordId = currentUser.role === 'landlord' ? currentUser.id : (settings.landlordId || 'main');
    const updated = { ...rm, ...updates };
    const save = saveRoomToSupabase(updated, rm.landlordId || targetLandlordId, settings.houseName, settings.houseAddress);
    if (updated.imageUrls !== undefined && !(await save)) return false;
    setRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, ...updates } : r)));
    return true;
  };

  const deleteRoom = (roomId: string) => {
    deleteRoomFromSupabase(roomId);
    setRooms((prev) => prev.filter((r) => r.id !== roomId));
    setUsers((prev) =>
      prev.map((u) => {
        if (u.roomId === roomId) {
          const updatedUser = {
            ...u,
            roomId: undefined,
            status: 'pending_approval' as const,
          };
          saveProfileToSupabase(updatedUser);
          return updatedUser;
        }
        return u;
      })
    );
  };

  const updateRoomMeterReading = (roomId: string, currentKwh: number, currentWaterM3: number) => {
    const existing = telemetry[roomId];
    const updatedItem: RealtimeTelemetry = {
      roomId,
      currentKwh,
      currentWaterM3,
      voltage: existing?.voltage ?? 220.0,
      currentAmps: existing?.currentAmps ?? 0,
      powerWatts: existing?.powerWatts ?? 0,
      waterFlowRateLpm: existing?.waterFlowRateLpm ?? 0,
      lastTelemetryPing: new Date().toLocaleString('vi-VN'),
      dailyKwhTrend: existing?.dailyKwhTrend ?? [],
      dailyWaterTrend: existing?.dailyWaterTrend ?? [],
      aiAnomalyFlag: existing?.aiAnomalyFlag ?? false,
      aiAnomalyReason: existing?.aiAnomalyReason,
    };
    setTelemetry((prev) => ({ ...prev, [roomId]: updatedItem }));
    saveTelemetryToSupabase(updatedItem, currentUser.name || 'Chủ trọ');
  };

  // 5. Pricing Update & Automatic Broadcast
  const updatePricing = async (updates: Partial<LandlordSettings>, sendBroadcastNotice = true) => {
    const targetLandlordId = currentUser.role === 'landlord' ? currentUser.id : (settings.landlordId || 'main');
    const oldSettings = { ...settings };
    const newSettings: LandlordSettings = { ...settings, ...updates, landlordId: targetLandlordId };
    if (isSupabaseConfigured() && !(await saveSettingsToSupabase(newSettings, updates.houseCoverUrl, true))) return false;
    setSettings(newSettings);
    localStorage.setItem(`${STORAGE_KEY}_settings_${targetLandlordId}`, JSON.stringify(newSettings));

    if (currentUser.role === 'landlord' && (updates.houseName !== undefined || updates.houseAddress !== undefined)) {
      const updatedLandlord: User = {
        ...currentUser,
        houseName: newSettings.houseName,
        houseAddress: newSettings.houseAddress,
      };
      setCurrentUser(updatedLandlord);
      setUsers((prev) => prev.map((u) => (u.id === currentUser.id ? updatedLandlord : u)));
      saveProfileToSupabase(updatedLandlord);
    }

    if (sendBroadcastNotice) {
      const priceChanges: string[] = [];
      if (updates.electricityRate && updates.electricityRate !== oldSettings.electricityRate) {
        priceChanges.push(`Điện: ${updates.electricityRate.toLocaleString('vi-VN')} đ/kWh`);
      }
      if (updates.waterRate && updates.waterRate !== oldSettings.waterRate) {
        priceChanges.push(`Nước: ${updates.waterRate.toLocaleString('vi-VN')} đ/m³`);
      }
      if (updates.internetFee && updates.internetFee !== oldSettings.internetFee) {
        priceChanges.push(`Wifi: ${updates.internetFee.toLocaleString('vi-VN')} đ/phòng`);
      }
      if (updates.garbageFee && updates.garbageFee !== oldSettings.garbageFee) {
        priceChanges.push(`Rác: ${updates.garbageFee.toLocaleString('vi-VN')} đ/phòng`);
      }
      if (updates.serviceFee && updates.serviceFee !== oldSettings.serviceFee) {
        priceChanges.push(`Dịch vụ: ${updates.serviceFee.toLocaleString('vi-VN')} đ/phòng`);
      }

      const desc =
        priceChanges.length > 0
          ? `Chủ nhà đã cập nhật biểu giá mới: ${priceChanges.join(', ')}. Biểu giá này được hệ thống tự động ghi nhận và áp dụng cho toàn bộ dãy trọ từ kỳ tiếp theo.`
          : 'Chủ nhà đã cập nhật thông tin cài đặt dãy trọ.';

      broadcastNotice('Thông báo: Cập nhật biểu giá & dịch vụ dãy trọ', desc, 'high');
    }
    return true;
  };

  const broadcastNotice = (title: string, message: string, priority: 'normal' | 'high' | 'urgent' = 'normal') => {
    const targetLandlordId = currentUser.role === 'landlord' ? currentUser.id : (settings.landlordId || 'main');
    const notif: AppNotification = {
      id: `notif_${Date.now()}`,
      senderId: currentUser.id,
      senderName: currentUser.name,
      receiverId: 'all_tenants',
      landlordId: targetLandlordId,
      type: 'general',
      title,
      message,
      timestamp: 'Vừa xong',
      isRead: false,
      priority,
    };
    setNotifications((prev) => [notif, ...prev]);
    saveNotificationToSupabase(notif);
  };

  // 6. Invoices Management
  const createManualInvoice = ({
    roomId,
    monthYear,
    extraFee,
    extraFeeReason,
    applyToAllRooms,
    electricityStart,
    electricityEnd,
    waterStart,
    waterEnd,
  }: {
    roomId: string;
    monthYear: string;
    extraFee: number;
    extraFeeReason: string;
    applyToAllRooms?: boolean;
    electricityStart?: number;
    electricityEnd?: number;
    waterStart?: number;
    waterEnd?: number;
  }) => {
    const targetLandlordId = currentUser.role === 'landlord' ? currentUser.id : (settings.landlordId || 'main');
    const landlordRooms = rooms.filter((r) => !targetLandlordId || targetLandlordId === 'main' || r.landlordId === targetLandlordId);
    const targetRooms = applyToAllRooms
      ? landlordRooms.filter((r) => r.status === 'occupied')
      : landlordRooms.filter((r) => r.id === roomId);

    targetRooms.forEach((rm) => {
      const tenant = users.find((u) => u.id === rm.currentTenantId);
      const contract = contracts.find((c) => c.roomId === rm.id && c.status === 'active');
      const tel = telemetry[rm.id];

      const isPrepaid = (contract?.prepaidMonthsRemaining || 0) > 0;
      const rent = isPrepaid ? 0 : rm.basePrice;

      const eStart = !applyToAllRooms && electricityStart !== undefined ? electricityStart : rm.electricityMeterStart || 0;
      const eEnd = !applyToAllRooms && electricityEnd !== undefined ? electricityEnd : tel?.currentKwh ?? eStart;
      const elecUsed = Math.max(0, eEnd - eStart);

      const wStart = !applyToAllRooms && waterStart !== undefined ? waterStart : rm.waterMeterStart || 0;
      const wEnd = !applyToAllRooms && waterEnd !== undefined ? waterEnd : tel?.currentWaterM3 ?? wStart;
      const waterUsed = Math.max(0, wEnd - wStart);

      const elecTotal = elecUsed * settings.electricityRate;
      const waterTotal = waterUsed * settings.waterRate;
      const total =
        rent + elecTotal + waterTotal + settings.garbageFee + settings.internetFee + settings.serviceFee + extraFee;

      const newInv: Invoice = {
        id: `inv_${Date.now()}_${rm.id}`,
        invoiceCode: `HD-${monthYear.replace(/[^\d]/g, '')}-${rm.roomNumber.replace(/\D/g, '') || 'P'}`,
        landlordId: rm.landlordId || targetLandlordId,
        tenantId: tenant?.id || rm.currentTenantId || '',
        tenantName: tenant?.name || rm.currentTenantName || 'Khách thuê',
        roomId: rm.id,
        roomNumber: rm.roomNumber,
        monthYear,
        createdAt: new Date().toISOString().split('T')[0],
        dueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        rentAmount: rent,
        isRentPrepaid: isPrepaid,
        electricityStart: eStart,
        electricityEnd: eEnd,
        electricityUsed: elecUsed,
        electricityRate: settings.electricityRate,
        electricityTotal: elecTotal,
        waterStart: wStart,
        waterEnd: wEnd,
        waterUsed: waterUsed,
        waterRate: settings.waterRate,
        waterTotal: waterTotal,
        garbageFee: settings.garbageFee,
        internetFee: settings.internetFee,
        serviceFee: settings.serviceFee,
        extraFee,
        extraFeeReason: extraFeeReason || (extraFee > 0 ? 'Phí phát sinh chung' : undefined),
        totalAmount: total,
        status: 'pending',
        bankInfo: {
          bankCode: settings.bankCode,
          bankName: settings.bankName,
          accountNumber: settings.accountNumber,
          accountName: settings.accountName,
          transferContent: `HG ${rm.roomNumber.replace(/\s+/g, '')} T${monthYear.replace(/[^\d]/g, '')}`,
        },
        aiGenerated: false,
      };

      setInvoices((prev) => [newInv, ...prev]);
      saveInvoiceToSupabase(newInv, contract?.id);

      // Cập nhật chỉ số đồng hồ mới nhất vào bảng chi_so nếu chủ trọ nhập số mới
      if (!applyToAllRooms && (electricityEnd !== undefined || waterEnd !== undefined)) {
        updateRoomMeterReading(rm.id, eEnd, wEnd);
      }

      if (tenant) {
        const notif: AppNotification = {
          id: `notif_${Date.now()}_${rm.id}`,
          senderId: targetLandlordId,
          senderName: `Chủ trọ ${getLandlordName()}`,
          receiverId: tenant.id,
          landlordId: targetLandlordId,
          type: 'invoice_ready',
          title: `Hóa đơn mới: Kỳ ${monthYear} - ${rm.roomNumber}`,
          message: `Hóa đơn đã được phát hành với tổng tiền ${total.toLocaleString('vi-VN')} đ. ${
            extraFee > 0 ? `(Gồm phí phát sinh: ${extraFeeReason} - ${extraFee.toLocaleString('vi-VN')} đ)` : ''
          }`,
          timestamp: 'Vừa xong',
          isRead: false,
          priority: 'high',
        };
        setNotifications((prev) => [notif, ...prev]);
        saveNotificationToSupabase(notif);
      }
    });
  };

  // 7. AI Batch Invoices Generator (Strictly real rooms & real meter readings)
  const generateAIInvoicesBatch = () => {
    const targetLandlordId = currentUser.role === 'landlord' ? currentUser.id : (settings.landlordId || 'main');
    const monthYear = `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`;
    const occupiedRooms = rooms.filter(
      (r) => r.status === 'occupied' && (!targetLandlordId || targetLandlordId === 'main' || r.landlordId === targetLandlordId)
    );

    if (occupiedRooms.length === 0) {
      return { count: 0, totalSum: 0 };
    }

    const validRooms = occupiedRooms.filter((rm) => {
      const tel = telemetry[rm.id];
      return tel && (tel.currentKwh > rm.electricityMeterStart || tel.currentWaterM3 > rm.waterMeterStart);
    });

    if (validRooms.length === 0) {
      return { count: 0, totalSum: 0 };
    }

    let totalSum = 0;

    const newInvoices: Invoice[] = validRooms.map((rm) => {
      const tenant = users.find((u) => u.id === rm.currentTenantId);
      const contract = contracts.find((c) => c.roomId === rm.id && c.status === 'active');
      const tel = telemetry[rm.id];

      const isPrepaid = (contract?.prepaidMonthsRemaining || 0) > 0;
      const rent = isPrepaid ? 0 : rm.basePrice;

      const elecStart = rm.electricityMeterStart;
      const elecEnd = tel?.currentKwh ?? elecStart;
      const elecUsed = Math.max(0, elecEnd - elecStart);

      const waterStart = rm.waterMeterStart;
      const waterEnd = tel?.currentWaterM3 ?? waterStart;
      const waterUsed = Math.max(0, waterEnd - waterStart);

      const elecTotal = elecUsed * settings.electricityRate;
      const waterTotal = waterUsed * settings.waterRate;
      const total = rent + elecTotal + waterTotal + settings.garbageFee + settings.internetFee + settings.serviceFee;

      totalSum += total;

      const inv: Invoice = {
        id: `inv_ai_${Date.now()}_${rm.id}`,
        invoiceCode: `AI-${monthYear.replace('/', '')}-${rm.roomNumber.replace(/\D/g, '') || 'P'}`,
        landlordId: rm.landlordId || targetLandlordId,
        tenantId: tenant?.id || rm.currentTenantId || '',
        tenantName: tenant?.name || rm.currentTenantName || 'Khách thuê',
        roomId: rm.id,
        roomNumber: rm.roomNumber,
        monthYear,
        createdAt: new Date().toISOString().split('T')[0],
        dueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        rentAmount: rent,
        isRentPrepaid: isPrepaid,
        electricityStart: elecStart,
        electricityEnd: elecEnd,
        electricityUsed: elecUsed,
        electricityRate: settings.electricityRate,
        electricityTotal: elecTotal,
        waterStart: waterStart,
        waterEnd: waterEnd,
        waterUsed: waterUsed,
        waterRate: settings.waterRate,
        waterTotal: waterTotal,
        garbageFee: settings.garbageFee,
        internetFee: settings.internetFee,
        serviceFee: settings.serviceFee,
        extraFee: 0,
        totalAmount: total,
        status: 'pending',
        bankInfo: {
          bankCode: settings.bankCode,
          bankName: settings.bankName,
          accountNumber: settings.accountNumber,
          accountName: settings.accountName,
          transferContent: `HG ${rm.roomNumber.replace(/\s+/g, '')} T${monthYear.replace('/', '')}`,
        },
        aiGenerated: true,
        aiNote: `AI tính toán tự động dựa trên số liệu thực tế: Điện tiêu thụ ${elecUsed} kWh, Nước tiêu thụ ${waterUsed} m³. ${
          isPrepaid ? 'Khách đã trả trước tiền phòng.' : ''
        }`,
      };

      saveInvoiceToSupabase(inv, contract?.id);
      return inv;
    });

    setInvoices((prev) => [...newInvoices, ...prev]);

    broadcastNotice(
      `Hệ thống AI vừa lập ${validRooms.length} hóa đơn kỳ ${monthYear} theo số liệu thật`,
      `Tổng giá trị hóa đơn xuất là ${totalSum.toLocaleString('vi-VN')} đ. Đã gửi thông báo thanh toán và mã VietQR tới từng phòng.`,
      'normal'
    );

    return { count: validRooms.length, totalSum };
  };

  // 8. Pay Invoice (Single month or Multi-month Prepayment)
  const payInvoice = (invoiceId: string, prepaidMonths = 1) => {
    const inv = invoices.find((i) => i.id === invoiceId);
    if (!inv) return;

    const isMultiMonth = prepaidMonths > 1;
    const targetLandlordId =
      inv.landlordId || (currentUser.role === 'tenant' ? currentUser.landlordId : undefined) || settings.landlordId;
    const activeContract = contracts.find((c) => c.roomId === inv.roomId && c.status === 'active');

    const updatedInv: Invoice = {
      ...inv,
      status: 'paid',
      paidAt: new Date().toLocaleString('vi-VN'),
      paymentMethod: 'vietqr',
      transactionRef: `FT${Date.now().toString().slice(-10)}`,
      prepaidMonthsPaidCount: prepaidMonths,
    };

    setInvoices((prev) => prev.map((item) => (item.id === invoiceId ? updatedInv : item)));
    saveInvoiceToSupabase(updatedInv, activeContract?.id);
    savePaymentAndReceiptToSupabase(updatedInv, activeContract?.id);

    if (isMultiMonth) {
      if (activeContract) {
        const updatedContract: Contract = {
          ...activeContract,
          prepaidMonthsRemaining: (activeContract.prepaidMonthsRemaining || 0) + (prepaidMonths - 1),
          prepaidUntil: new Date(Date.now() + prepaidMonths * 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        };
        saveContractToSupabase(updatedContract);
      }

      setContracts((prev) =>
        prev.map((c) =>
          c.roomId === inv.roomId && c.status === 'active'
            ? {
                ...c,
                prepaidMonthsRemaining: (c.prepaidMonthsRemaining || 0) + (prepaidMonths - 1),
                prepaidUntil: new Date(Date.now() + prepaidMonths * 30 * 24 * 60 * 60 * 1000)
                  .toISOString()
                  .split('T')[0],
              }
            : c
        )
      );

      const prepayNotice: AppNotification = {
        id: `notif_${Date.now()}`,
        senderId: currentUser.id,
        senderName: currentUser.name,
        receiverId: targetLandlordId,
        landlordId: targetLandlordId,
        type: 'prepayment_notice',
        title: 'Khách thanh toán trước tiền phòng nhiều tháng',
        message: `Người thuê ${inv.tenantName} (${inv.roomNumber}) đã đóng tiền phòng trước ${prepaidMonths} tháng. Hệ thống đã ghi nhận và sẽ tự động miễn tính tiền phòng trong các kỳ tới (chỉ xuất hóa đơn điện/nước/sinh hoạt).`,
        timestamp: 'Vừa xong',
        isRead: false,
        priority: 'high',
      };
      setNotifications((prev) => [prepayNotice, ...prev]);
      saveNotificationToSupabase(prepayNotice);
    } else {
      const payNotif: AppNotification = {
        id: `notif_${Date.now()}`,
        senderId: currentUser.id,
        senderName: currentUser.name,
        receiverId: targetLandlordId,
        landlordId: targetLandlordId,
        type: 'payment_received',
        title: 'Khách thuê đã chuyển khoản thanh toán',
        message: `Khách thuê ${inv.tenantName} (${inv.roomNumber}) đã thanh toán thành công hóa đơn ${inv.invoiceCode} số tiền ${inv.totalAmount.toLocaleString('vi-VN')} đ qua VietQR. Vui lòng bấm xác nhận.`,
        timestamp: 'Vừa xong',
        isRead: false,
        priority: 'normal',
      };
      setNotifications((prev) => [payNotif, ...prev]);
      saveNotificationToSupabase(payNotif);
    }

    try {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#f59e0b', '#10b981', '#3b82f6', '#ec4899'],
      });
    } catch {
      // ignore
    }
  };

  const confirmInvoicePayment = (invoiceId: string) => {
    const inv = invoices.find((i) => i.id === invoiceId);
    if (inv) {
      const activeContract = contracts.find((c) => c.roomId === inv.roomId && c.status === 'active');
      const updatedInv: Invoice = { ...inv, status: 'verified_by_host' };
      saveInvoiceToSupabase(updatedInv, activeContract?.id);
      savePaymentAndReceiptToSupabase(updatedInv, activeContract?.id);
    }
    setInvoices((prev) => prev.map((i) => (i.id === invoiceId ? { ...i, status: 'verified_by_host' } : i)));
  };

  // 9. Smart Security & Logs
  const addSecurityLog = (log: Omit<SecurityEventLog, 'id' | 'timestamp' | 'landlordId'>) => {
    const targetLandlordId =
      currentUser.role === 'landlord' ? currentUser.id : currentUser.landlordId || settings.landlordId || 'main';
    const newLog: SecurityEventLog = {
      ...log,
      id: `sec_${Date.now()}`,
      landlordId: targetLandlordId,
      timestamp: new Date().toLocaleString('vi-VN'),
    };
    setSecurityLogs((prev) => [newLog, ...prev]);
    saveSecurityLogToSupabase(newLog);
  };

  const toggleMainGate = (targetState?: 'locked' | 'unlocked') => {
    const nextState = targetState || (settings.mainGateState === 'locked' ? 'unlocked' : 'locked');
    const updatedSettings = { ...settings, mainGateState: nextState };
    setSettings(updatedSettings);
    saveSettingsToSupabase(updatedSettings);

    addSecurityLog({
      targetType: 'main_gate',
      targetLabel: 'Cổng chính dãy trọ',
      action: nextState === 'unlocked' ? 'unlock_remote' : 'lock_remote',
      performedBy: currentUser.name,
      role: currentUser.role,
      success: true,
      note: `Điều khiển ${nextState === 'unlocked' ? 'Mở cổng' : 'Khóa cổng'} từ xa qua Smart Hub.`,
    });
  };

  const updateMainGateSchedule = (enabled: boolean, lockTime: string, unlockTime: string) => {
    const updatedSettings = {
      ...settings,
      autoLockEnabled: enabled,
      autoLockTime: lockTime,
      autoUnlockTime: unlockTime,
    };
    setSettings(updatedSettings);
    saveSettingsToSupabase(updatedSettings);

    addSecurityLog({
      targetType: 'main_gate',
      targetLabel: 'Cổng chính dãy trọ',
      action: 'auto_schedule',
      performedBy: currentUser.name,
      role: currentUser.role,
      success: true,
      note: `Cài đặt lịch tự động khóa cổng: ${enabled ? `Khóa lúc ${lockTime} - Mở lúc ${unlockTime}` : 'Tắt tự động khóa'}.`,
    });
  };

  const changeMainGatePIN = (newPin: string) => {
    const updatedSettings = { ...settings, mainGatePasscode: newPin };
    setSettings(updatedSettings);
    saveSettingsToSupabase(updatedSettings);

    addSecurityLog({
      targetType: 'main_gate',
      targetLabel: 'Cổng chính dãy trọ',
      action: 'pin_change',
      performedBy: currentUser.name,
      role: currentUser.role,
      success: true,
      note: `Đã đổi mật khẩu cổng chính thành [${newPin}].`,
    });

    broadcastNotice(
      'Thông báo: Cập nhật mật khẩu cổng chính',
      `Chủ nhà đã cập nhật mật khẩu mới cho cổng chính dãy trọ. Mật khẩu mới: ${newPin}. Quý khách vui lòng ghi nhớ bảo mật.`,
      'high'
    );
  };

  const toggleRoomDoor = (roomId: string) => {
    const targetRoom = rooms.find((r) => r.id === roomId);
    if (targetRoom) {
      const nextState = targetRoom.doorLockState === 'locked' ? 'unlocked' : 'locked';
      const updatedRoom: Room = { ...targetRoom, doorLockState: nextState };
      saveRoomToSupabase(updatedRoom, targetRoom.landlordId, settings.houseName, settings.houseAddress);
    }

    setRooms((prev) =>
      prev.map((r) => {
        if (r.id === roomId) {
          const nextState = r.doorLockState === 'locked' ? 'unlocked' : 'locked';
          addSecurityLog({
            roomId,
            targetType: 'room_door',
            targetLabel: r.roomNumber,
            action: nextState === 'unlocked' ? 'unlock_remote' : 'lock_remote',
            performedBy: currentUser.name,
            role: currentUser.role,
            success: true,
            note: `${currentUser.name} điều khiển ${nextState === 'unlocked' ? 'Mở' : 'Khóa'} cửa phòng.`,
          });
          return { ...r, doorLockState: nextState };
        }
        return r;
      })
    );
  };

  const changeRoomDoorPIN = (roomId: string, newPin: string) => {
    const room = rooms.find((r) => r.id === roomId);
    if (room) {
      const updatedRoom: Room = { ...room, doorPasscode: newPin };
      saveRoomToSupabase(updatedRoom, room.landlordId, settings.houseName, settings.houseAddress);
    }

    setRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, doorPasscode: newPin } : r)));

    addSecurityLog({
      roomId,
      targetType: 'room_door',
      targetLabel: room?.roomNumber || `Phòng ${roomId}`,
      action: 'pin_change',
      performedBy: currentUser.name,
      role: currentUser.role,
      success: true,
      note: `Đã thay đổi mã PIN khóa cửa phòng thành [${newPin}].`,
    });
  };

  const triggerEmergencyAlarm = async (reason: string) => {
    if (currentUser.role === 'admin') {
      await rentalRpc<void>('rental_admin_alarm', { reason });
      setSettings((prev) => ({ ...prev, adminAlarmReason: reason.trim().slice(0, 500) }));
      return;
    }
    setSettings((prev) => {
      const updated = {
        ...prev,
        emergencyAlarmActive: true,
        emergencyAlarmReason: reason,
      };
      saveSettingsToSupabase(updated);
      return updated;
    });

    addSecurityLog({
      targetType: 'main_gate',
      targetLabel: 'Toàn bộ dãy trọ',
      action: 'emergency_alarm',
      performedBy: currentUser.name,
      role: currentUser.role,
      success: true,
      note: `KÍCH HOẠT BÁO ĐỘNG KHẨN CẤP: ${reason}`,
    });

    broadcastNotice(
      '🚨 BÁO ĐỘNG AN NINH KHẨN CẤP TỪ XA!',
      `Cảnh báo khẩn từ Chủ nhà: ${reason}. Đề nghị toàn thể quý khách ở trong phòng an toàn, kiểm tra cửa nẻo hoặc liên hệ quản lý ngay.`,
      'urgent'
    );
  };

  const dismissEmergencyAlarm = async () => {
    if (currentUser.role === 'admin') {
      await rentalRpc<void>('rental_admin_alarm', { reason: null });
      setSettings((prev) => ({ ...prev, adminAlarmReason: undefined }));
      return;
    }
    setSettings((prev) => {
      const updated = {
        ...prev,
        emergencyAlarmActive: false,
        emergencyAlarmReason: undefined,
      };
      saveSettingsToSupabase(updated);
      return updated;
    });
  };

  // 10. Issues / Maintenance Tickets
  const createIssue = (data: {
    category: IssueTicket['category'];
    title: string;
    description: string;
    urgency: IssueTicket['urgency'];
    photos?: string[];
  }) => {
    const room = rooms.find((r) => r.id === currentUser.roomId) ||
      rooms[0] || { id: 'room_custom', roomNumber: 'Phòng thuê', landlordId: '' };
    const targetLandlordId = currentUser.landlordId || (room as Room).landlordId || settings.landlordId || 'main';
    const newIssue: IssueTicket = {
      id: `issue_${Date.now()}`,
      ticketCode: `SC-${Math.floor(1000 + Math.random() * 9000)}`,
      tenantId: currentUser.id,
      tenantName: currentUser.name,
      landlordId: targetLandlordId,
      roomId: room.id,
      roomNumber: room.roomNumber,
      category: data.category,
      title: data.title,
      description: data.description,
      urgency: data.urgency,
      photos:
        data.photos || ['https://images.unsplash.com/photo-1584622650111-993a426fbf0a?w=400&auto=format&fit=crop&q=80'],
      status: 'pending',
      createdAt: new Date().toLocaleString('vi-VN'),
    };

    setIssues((prev) => [newIssue, ...prev]);
    saveIssueToSupabase(newIssue);

    const notif: AppNotification = {
      id: `notif_${Date.now()}`,
      senderId: currentUser.id,
      senderName: currentUser.name,
      receiverId: targetLandlordId,
      landlordId: targetLandlordId,
      type: 'maintenance',
      title: `Báo cáo sự cố mới: ${room.roomNumber}`,
      message: `${currentUser.name} báo cáo: ${data.title} (Mức độ: ${
        data.urgency === 'critical' ? 'Khẩn cấp' : data.urgency === 'high' ? 'Cao' : 'Bình thường'
      }).`,
      timestamp: 'Vừa xong',
      isRead: false,
      priority: data.urgency === 'critical' || data.urgency === 'high' ? 'high' : 'normal',
    };
    setNotifications((prev) => [notif, ...prev]);
    saveNotificationToSupabase(notif);
  };

  const updateIssueStatus = (issueId: string, status: IssueTicket['status'], landlordNote?: string) => {
    const issue = issues.find((i) => i.id === issueId);
    if (issue) {
      const updatedIssue: IssueTicket = {
        ...issue,
        status,
        landlordNote: landlordNote || issue.landlordNote,
        hostResponse: landlordNote || issue.hostResponse,
        resolvedAt: status === 'resolved' ? new Date().toLocaleString('vi-VN') : undefined,
      };
      saveIssueToSupabase(updatedIssue);
    }

    setIssues((prev) =>
      prev.map((i) =>
        i.id === issueId
          ? {
              ...i,
              status,
              landlordNote: landlordNote || i.landlordNote,
              hostResponse: landlordNote || i.hostResponse,
              resolvedAt: status === 'resolved' ? new Date().toLocaleString('vi-VN') : undefined,
            }
          : i
      )
    );

    if (issue) {
      const targetLandlordId = issue.landlordId || (currentUser.role === 'landlord' ? currentUser.id : settings.landlordId);
      const statusText =
        status === 'resolved' ? 'Đã xử lý khắc phục xong' : status === 'in_progress' ? 'Đang tiến hành sửa chữa' : 'Đã tiếp nhận';
      const notif: AppNotification = {
        id: `notif_${Date.now()}`,
        senderId: targetLandlordId,
        senderName: `Chủ trọ ${getLandlordName()}`,
        receiverId: issue.tenantId,
        landlordId: targetLandlordId,
        type: 'maintenance',
        title: `Cập nhật xử lý sự cố [${issue.ticketCode}]`,
        message: `Chủ nhà đã cập nhật trạng thái: ${statusText}. ${landlordNote ? `Ghi chú: ${landlordNote}` : ''}`,
        timestamp: 'Vừa xong',
        isRead: false,
        priority: 'normal',
      };
      setNotifications((prev) => [notif, ...prev]);
      saveNotificationToSupabase(notif);
    }
  };

  // 11. Admin & System Management
  const toggleUserLock = async (userId: string) => {
    const user = users.find((candidate) => candidate.id === userId);
    if (!user) throw new Error('Không tìm thấy tài khoản.');
    const status = user.status === 'locked' ? 'active' : 'locked';
    await rentalRpc<void>('rental_admin_account_status', { target_id: userId, new_status: status });
    setUsers((current) => current.map((candidate) => candidate.id === userId ? { ...candidate, status } : candidate));
  };

  const deleteUser = async (userId: string) => {
    await rentalRpc<void>('rental_admin_remove', { target_id: userId });
    localStorage.removeItem(`${STORAGE_KEY}_settings_${userId}`);
    localStorage.removeItem(`${STORAGE_KEY}_features_${userId}`);
    await hydrateAllFromSupabase();
  };

  const deleteAllNonAdminUsers = async () => {
    await rentalRpc<void>('rental_admin_remove', { target_id: null, confirm_all: true });
    hydrationVersion.current += 1;
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(`${STORAGE_KEY}_settings_`) || key.startsWith(`${STORAGE_KEY}_features_`)) {
        localStorage.removeItem(key);
      }
    }
    setUsers((current) => current.filter((user) => user.role === 'admin'));
    setSettings(INITIAL_LANDLORD_SETTINGS);
    setRooms([]);
    setContracts([]);
    setInvoices([]);
    setIssues([]);
    setJoinRequests([]);
    setNotifications([]);
    setTelemetry({});
    setComplaints([]);
    setLicenses([]);
    setSecurityLogs([]);
    window.dispatchEvent(new Event('rental-alerts-refresh'));
  };
  const regenerateHostCode = (targetLandlordId?: string) => {
    const newCode = generateRandomHostCode();
    const targetId = targetLandlordId || (currentUser.role === 'landlord' ? currentUser.id : settings.landlordId);

    setSettings((prev) => {
      const updated = { ...prev, hostCode: newCode };
      saveSettingsToSupabase(updated);
      return updated;
    });

    setUsers((prev) =>
      prev.map((u) => {
        if (
          u.id === targetId ||
          (u.role === 'landlord' && (targetLandlordId ? u.id === targetLandlordId : u.id === currentUser.id))
        ) {
          const updatedUser = { ...u, hostCode: newCode };
          saveProfileToSupabase(updatedUser);
          if (currentUser.id === u.id) {
            setCurrentUser(updatedUser);
          }
          return updatedUser;
        }
        return u;
      })
    );

    return newCode;
  };

  const submitComplaint = (type: ComplaintReport['type'], title: string, content: string) => {
    const newComp: ComplaintReport = {
      id: `comp_${Date.now()}`,
      userId: currentUser.id,
      userName: currentUser.name,
      userRole: currentUser.role,
      targetLandlordId: currentUser.landlordId || settings.landlordId,
      type,
      title,
      content,
      status: 'open',
      createdAt: new Date().toLocaleString('vi-VN'),
    };
    setComplaints((prev) => [newComp, ...prev]);
    saveComplaintToSupabase(newComp);

    const adminNotif: AppNotification = {
      id: `notif_${Date.now()}`,
      senderId: currentUser.id,
      senderName: currentUser.name,
      receiverId: 'admin',
      type: 'general',
      title: 'Khiếu nại / Góp ý mới từ người dùng',
      message: `${currentUser.name} (${currentUser.role === 'tenant' ? 'Khách thuê' : 'Chủ trọ'}) gửi phản ánh: ${title}`,
      timestamp: 'Vừa xong',
      isRead: false,
      priority: 'high',
    };
    setNotifications((prev) => [adminNotif, ...prev]);
    saveNotificationToSupabase(adminNotif);
  };

  const updateFeatureFlags = useCallback((flags: Partial<SystemFeatureFlags>, targetLandlordId?: string) =>
    rentalRpc<Partial<SystemFeatureFlags>>('rental_admin_features', { target_id: targetLandlordId ?? null, flags }), []);

  const resolveComplaint = async (complaintId: string, response: string) => {
    await rentalRpc<void>('rental_admin_resolve_complaint', { complaint_id: complaintId, response });
    setComplaints((current) => current.map((complaint) =>
      complaint.id === complaintId ? { ...complaint, status: 'resolved', adminResponse: response.trim() } : complaint));
  };
  const issueLicense = (landlordId: string, plan: SystemLicense['plan'], maxRooms: number) => {
    const landlord = users.find((u) => u.id === landlordId);
    const newLic: SystemLicense = {
      id: `lic_${Date.now()}`,
      landlordId,
      landlordName: landlord?.name || 'Chủ trọ',
      plan,
      maxRooms,
      status: 'active',
      activationKey: `SMART-RENT-${plan.slice(0, 3).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}-${Math.random()
        .toString(36)
        .substring(2, 6)
        .toUpperCase()}`,
      issuedDate: new Date().toISOString().split('T')[0],
      expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      pricePaid: plan === 'Đại đô thị (Enterprise)' ? 4900000 : plan === 'Chuyên nghiệp (Pro)' ? 2400000 : 990000,
    };
    setLicenses((prev) => [newLic, ...prev]);
    saveLicenseToSupabase(newLic);
  };

  const updateUserProfile = async (updates: Partial<User>) => {
    if (currentUser.role === 'admin' && isSupabaseConfigured()) {
      const { name, phone, idCard, age, avatar } = updates;
      const changes = { name, phone, idCard, age, avatar };
      await rentalRpc<void>('rental_admin_profile', { changes });
      const saved = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
      setCurrentUser((previous) => ({ ...previous, ...saved }));
      setUsers((previous) => previous.map((user) => user.id === currentUser.id ? { ...user, ...saved } : user));
      return;
    }
    setCurrentUser((prev) => {
      const updated = { ...prev, ...updates };
      setUsers((uList) => uList.map((u) => (u.id === prev.id ? updated : u)));

      if (isSupabaseConfigured()) {
        saveProfileToSupabase(updated).catch(console.error);
      }

      if (prev.role === 'landlord' && (updates.houseName !== undefined || updates.houseAddress !== undefined)) {
        const newSettings: LandlordSettings = {
          ...settings,
          landlordId: prev.id,
          ...(updates.houseName !== undefined ? { houseName: updates.houseName.trim() } : {}),
          ...(updates.houseAddress !== undefined ? { houseAddress: updates.houseAddress.trim() } : {}),
        };
        setSettings(newSettings);
        localStorage.setItem(`${STORAGE_KEY}_settings_${prev.id}`, JSON.stringify(newSettings));
        saveClusterToSupabase(prev.id, newSettings.houseName, newSettings.houseAddress);
        saveSettingsToSupabase(newSettings);
      }

      return updated;
    });
  };

  const changePassword = async (
    oldPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; message: string }> => {
    if (!currentUser || !currentUser.id) {
      return { success: false, message: 'Bạn chưa đăng nhập vào hệ thống!' };
    }

    const cleanOld = (oldPassword || '').trim();
    const cleanNew = (newPassword || '').trim();

    if (!cleanOld) {
      return { success: false, message: 'Vui lòng nhập mật khẩu hiện tại!' };
    }

    if (!cleanNew || cleanNew.length < 6) {
      return { success: false, message: 'Mật khẩu mới phải có ít nhất 6 ký tự để đảm bảo an toàn!' };
    }

    if (cleanOld === cleanNew) {
      return { success: false, message: 'Mật khẩu mới không được trùng với mật khẩu cũ!' };
    }

    if (supabase && currentUser.role === 'admin') {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user.email) return { success: false, message: 'Hãy đăng nhập bằng tài khoản admin Supabase Auth đã liên kết.' };
      const { error: verifyError } = await supabase.auth.signInWithPassword({ email: session.user.email, password: cleanOld });
      if (verifyError) return { success: false, message: 'Không xác thực được mật khẩu hiện tại.' };
      const { error } = await supabase.auth.updateUser({ password: cleanNew });
      return error ? { success: false, message: error.message }
        : { success: true, message: 'Đã đổi mật khẩu đăng nhập trên Supabase Auth.' };
    }

    let isOldValid = false;
    if (currentUser.role === 'admin' || currentUser.id === 'admin_root') {
      const currentHash = currentUser.passwordHash || ADMIN_PASSWORD_HASH;
      isOldValid = await verifyPassword(cleanOld, currentHash);
    } else if (currentUser.passwordHash) {
      isOldValid = await verifyPassword(cleanOld, currentUser.passwordHash);
    } else {
      isOldValid = true;
    }

    if (!isOldValid) {
      return { success: false, message: 'Mật khẩu hiện tại không chính xác! Vui lòng thử lại.' };
    }

    const newHash = await hashPassword(cleanNew);
    const updatedUser: User = {
      ...currentUser,
      passwordHash: newHash,
    };

    setCurrentUser(updatedUser);
    setUsers((prev) => prev.map((u) => (u.id === currentUser.id ? updatedUser : u)));

    if (isSupabaseConfigured()) {
      await changePasswordInSupabase(currentUser, cleanOld, cleanNew);
      await saveProfileToSupabase(updatedUser);
    }

    return {
      success: true,
      message: 'Đổi mật khẩu thành công! Mật khẩu mới đã được băm bảo mật và đồng bộ vào CSDL SQL.',
    };
  };

  const resetPasswordByEmailAndCccd = async (
    email: string,
    cccd: string,
    newPassword: string
  ): Promise<{ success: boolean; message: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanCccd = cccd.trim().replace(/\s+/g, '');
    const cleanNew = (newPassword || '').trim();

    if (!cleanEmail || !cleanCccd) {
      return { success: false, message: 'Vui lòng nhập đầy đủ Email và Số CCCD!' };
    }

    if (!cleanNew || cleanNew.length < 6) {
      return { success: false, message: 'Mật khẩu mới phải có ít nhất 6 ký tự để bảo vệ tài khoản!' };
    }

    if (isSupabaseConfigured()) {
      const supaRes = await resetPasswordWithEmailAndCccd(cleanEmail, cleanCccd, cleanNew);
      if (supaRes.success) {
        const newHash = await hashPassword(cleanNew);
        setUsers((prev) =>
          prev.map((u) => {
            if (
              (u.email && u.email.toLowerCase() === cleanEmail) ||
              (u.idCard && u.idCard.replace(/\s+/g, '') === cleanCccd)
            ) {
              return { ...u, passwordHash: newHash };
            }
            return u;
          })
        );
      }
      return supaRes;
    }

    const targetUser = users.find(
      (u) =>
        u.email.toLowerCase() === cleanEmail &&
        u.idCard &&
        u.idCard.replace(/\s+/g, '') === cleanCccd
    );

    if (!targetUser) {
      return {
        success: false,
        message: 'Không tìm thấy tài khoản có Email và CCCD khớp nhau trên CSDL!',
      };
    }

    const newHash = await hashPassword(cleanNew);
    const updated = { ...targetUser, passwordHash: newHash };
    setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? updated : u)));

    return {
      success: true,
      message: `Đổi mật khẩu thành công cho ${targetUser.name}! Bạn có thể đăng nhập ngay bằng mật khẩu mới.`,
    };
  };

  const resetAllData = () => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(`${STORAGE_KEY}_`) && !key.endsWith('_current_user') && !key.endsWith('_is_authenticated')) {
        localStorage.removeItem(key);
      }
    }
    window.location.reload();
  };
  const filteredUsers = React.useMemo(() => {
    if (currentUser.role === 'landlord') {
      return users.filter((u) => u.role === 'admin' || u.id === currentUser.id || u.landlordId === currentUser.id);
    }
    if (currentUser.role === 'tenant') {
      return users.filter(
        (u) =>
          u.role === 'admin' ||
          u.id === currentUser.id ||
          u.id === currentUser.landlordId ||
          u.landlordId === currentUser.landlordId
      );
    }
    return users;
  }, [users, currentUser]);

  const filteredRooms = React.useMemo(() => {
    if (currentUser.role === 'landlord') {
      return rooms.filter((r) => r.landlordId === currentUser.id);
    }
    if (currentUser.role === 'tenant') {
      return rooms.filter((r) => r.landlordId === currentUser.landlordId);
    }
    return rooms;
  }, [rooms, currentUser]);

  const filteredContracts = React.useMemo(() => {
    if (currentUser.role === 'landlord') {
      return contracts.filter((c) => c.landlordId === currentUser.id);
    }
    if (currentUser.role === 'tenant') {
      return contracts.filter((c) => c.tenantId === currentUser.id);
    }
    return contracts;
  }, [contracts, currentUser]);

  const filteredInvoices = React.useMemo(() => {
    if (currentUser.role === 'landlord') {
      return invoices.filter((i) => i.landlordId === currentUser.id);
    }
    if (currentUser.role === 'tenant') {
      return invoices.filter((i) => i.roomId === currentUser.roomId);
    }
    return invoices;
  }, [invoices, currentUser]);

  const filteredIssues = React.useMemo(() => {
    if (currentUser.role === 'landlord') {
      return issues.filter((i) => i.landlordId === currentUser.id);
    }
    if (currentUser.role === 'tenant') {
      return issues.filter((i) => i.tenantId === currentUser.id);
    }
    return issues;
  }, [issues, currentUser]);

  const filteredJoinRequests = React.useMemo(() => {
    if (currentUser.role === 'landlord') {
      return joinRequests.filter((j) => j.landlordId === currentUser.id);
    }
    if (currentUser.role === 'tenant') {
      return joinRequests.filter((j) => j.tenantId === currentUser.id);
    }
    return joinRequests;
  }, [joinRequests, currentUser]);

  const filteredComplaints = React.useMemo(() => {
    if (currentUser.role === 'landlord') {
      return complaints.filter((c) => c.targetLandlordId === currentUser.id);
    }
    if (currentUser.role === 'tenant') {
      return complaints.filter((c) => c.userId === currentUser.id);
    }
    return complaints;
  }, [complaints, currentUser]);

  const filteredSecurityLogs = React.useMemo(() => {
    if (currentUser.role === 'landlord') {
      return securityLogs.filter((s) => s.landlordId === currentUser.id);
    }
    if (currentUser.role === 'tenant') {
      return securityLogs.filter((s) => !s.roomId || s.roomId === currentUser.roomId);
    }
    return securityLogs;
  }, [securityLogs, currentUser]);

  const currentHouseName = React.useMemo(() => {
    if (currentUser.role === 'admin') {
      return 'Quản Trị Hệ Thống';
    }
    if (currentUser.role === 'landlord') {
      if (settings.houseName && settings.houseName !== 'Dãy Trọ Của Tôi') {
        return settings.houseName;
      }
      return currentUser.houseName || (currentUser.name ? `Dãy Trọ ${currentUser.name}` : 'Dãy Trọ');
    }
    if (currentUser.role === 'tenant') {
      if (!currentUser.landlordId) {
        const pendingReq = joinRequests.find(
          (r) =>
            (r.tenantId === currentUser.id || (currentUser.phone && r.tenantPhone === currentUser.phone)) &&
            r.status === 'pending'
        );
        if (pendingReq && pendingReq.landlordId) {
          const l = users.find((u) => u.id === pendingReq.landlordId);
          if (settings.houseName && settings.houseName !== 'Dãy Trọ Của Tôi') {
            return settings.houseName;
          }
          return l?.houseName || (l?.name ? `Dãy Trọ ${l.name}` : 'Dãy Trọ Đang Chờ Duyệt');
        }
        return 'Chưa kết nối trọ';
      }
      if (settings.houseName && settings.houseName !== 'Dãy Trọ Của Tôi') {
        return settings.houseName;
      }
      const landlord = users.find((u) => u.id === currentUser.landlordId);
      return landlord?.houseName || (landlord?.name ? `Dãy Trọ ${landlord.name}` : 'Dãy Trọ');
    }
    return settings.houseName || 'Dãy Trọ';
  }, [currentUser, settings.houseName, joinRequests, users]);

  return (
    <RentalContext.Provider
      value={{
        acceptVerifiedAccount: async (user) => {
          setUsers((previous) => [...previous.filter((entry) => entry.id !== user.id), user]);
          setCurrentUser(user);
          setIsAuthenticated(true);
        },
        isAuthenticated,
        isSupabaseConnected: isSupabaseConfigured(),
        login,
        registerUser,
        logout,
        currentUser,
        setCurrentUser,
        users: filteredUsers,
        switchUserById,
        switchRoleQuick,
        currentHouseName,
        settings,
        rooms: filteredRooms,
        contracts: filteredContracts,
        invoices: filteredInvoices,
        issues: filteredIssues,
        notifications: userNotifications,
        joinRequests: filteredJoinRequests,
        telemetry,
        licenses,
        complaints: filteredComplaints,
        securityLogs: filteredSecurityLogs,
        unreadNotifsCount,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        submitHostCode,
        approveJoinRequest,
        rejectJoinRequest,
        removeTenantFromRoom,
        checkoutTenant,
        syncToGoogleSheet,
        syncAllTenantsToGoogleSheet,
        testGoogleSheetConnection,
        updateGoogleSheetSettings,
        addRoom,
        updateRoom,
        deleteRoom,
        updateRoomMeterReading,
        updatePricing,
        broadcastNotice,
        updateContract,
        createContractCustom,
        deleteContract,
        createManualInvoice,
        generateAIInvoicesBatch,
        payInvoice,
        confirmInvoicePayment,
        verifyPaymentByHost: confirmInvoicePayment,
        toggleMainGate,
        updateMainGateSchedule,
        changeMainGatePIN,
        toggleRoomDoor,
        changeRoomDoorPIN,
        triggerEmergencyAlarm,
        dismissEmergencyAlarm,
        createIssue,
        updateIssueStatus,
        updateFeatureFlags,
        toggleUserLock,
        deleteUser,
        deleteAllNonAdminUsers,
        regenerateHostCode,
        submitComplaint,
        resolveComplaint,
        issueLicense,
        updateUserProfile,
        changePassword,
        resetPasswordByEmailAndCccd,
        resetAllData,
      }}
    >
      {children}
    </RentalContext.Provider>
  );
};

export const useRental = () => {
  const context = useContext(RentalContext);
  if (!context) {
    throw new Error('useRental must be used within a RentalProvider');
  }
  return context;
};
