import type { PublicRoomListing } from '../types';
import { getRoomPhotoUrls, isCloudinaryPhotoUrl } from './roomPhotos';
import { supabase } from './supabase';

export type PublicCluster = {
  id: string;
  ten: string;
  dia_chi: string | null;
  anh_bia: string | null;
  gia_dien: number | null;
  gia_nuoc: number | null;
  so_phong_trong: number;
  so_phong_thue: number;
  gia_thap: number | null;
  gia_cao: number | null;
};

export type PublicRoom = PublicRoomListing & { status: 'available' | 'occupied' };
export type RoomStatusFilter = 'all' | PublicRoom['status'];
export type ClusterFilters = { query: string; price: string; vacant: boolean; sort: string };
export type FeedPage<T> = { items: T[]; hasNext: boolean };
export const clusterPageSize = 12;
export const roomPageSize = 18;

export async function loadPublicClusters(filters: ClusterFilters, page: number, signal: AbortSignal): Promise<FeedPage<PublicCluster>> {
  if (!supabase) throw new Error('Danh sách dãy trọ chưa được kết nối.');
  const [min, max] = filters.price.split(':');
  const { data, error } = await supabase.rpc('tim_day_tro', {
    tu_khoa: filters.query,
    gia_tu: min ? Number(min) : null,
    gia_den: max ? Number(max) : null,
    chi_con_trong: filters.vacant,
    sap_xep: filters.sort,
    bo_qua: page * clusterPageSize,
  }).abortSignal(signal);
  if (error) throw error;
  const rows = (data ?? []) as PublicCluster[];
  return { items: rows.slice(0, clusterPageSize), hasNext: rows.length > clusterPageSize };
}

export async function loadPublicClusterBannerPhotos(signal: AbortSignal): Promise<string[]> {
  if (!supabase) return [];
  const covers = new Set<string>();
  const pageSize = 100;
  for (let offset = 0; !signal.aborted; offset += pageSize) {
    const { data, error } = await supabase.rpc('danh_sach_anh_bia_cong_khai', { bo_qua: offset }).abortSignal(signal);
    if (error?.code === 'PGRST202' && offset === 0) break;
    if (error) throw error;
    const rows = (data ?? []) as { anh_bia: string }[];
    for (const { anh_bia } of rows) if (isCloudinaryPhotoUrl(anh_bia)) covers.add(anh_bia);
    if (rows.length < pageSize) return [...covers];
  }

  // Keep the slideshow usable on databases that still only have the original feed RPC.
  for (let page = 0; !signal.aborted; page += 1) {
    const { items, hasNext } = await loadPublicClusters({ query: '', price: ':', vacant: false, sort: 'name' }, page, signal);
    for (const { anh_bia } of items) if (isCloudinaryPhotoUrl(anh_bia)) covers.add(anh_bia);
    if (!hasNext) break;
  }
  return [...covers];
}

export async function loadPublicClusterRooms(id: string, status: RoomStatusFilter, page: number, signal: AbortSignal): Promise<FeedPage<PublicRoom>> {
  if (!supabase) throw new Error('Danh sách phòng chưa được kết nối.');
  const { data, error } = await supabase.rpc('phong_cong_khai_cua_day', {
    day_id: id,
    tinh_trang: status,
    bo_qua: page * roomPageSize,
  }).abortSignal(signal);
  if (error) throw error;
  const rows = data ?? [];
  return {
    items: rows.slice(0, roomPageSize).map((row) => ({
      id: row.id,
      roomNumber: row.ten,
      areaM2: Number(row.dien_tich),
      basePrice: Number(row.gia),
      status: row.trang_thai,
      imageUrls: getRoomPhotoUrls(row.anh),
    })),
    hasNext: rows.length > roomPageSize,
  };
}
