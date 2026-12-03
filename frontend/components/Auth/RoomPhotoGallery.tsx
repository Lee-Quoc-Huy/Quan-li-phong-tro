import { useState } from 'react';
import { ChevronLeft, ChevronRight, Image } from 'lucide-react';
import type { PublicRoomListing } from '../../types';

export function RoomPhotoGallery({ room }: { room: PublicRoomListing }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const urls = room.imageUrls ?? [];
  const index = selectedIndex < urls.length ? selectedIndex : 0;
  const url = urls[index];
  const hasPhoto = Boolean(url) && !failedUrls.includes(url);

  return (
    <div className="relative aspect-[16/10] overflow-hidden bg-emerald-950/10">
      {hasPhoto ? (
        <img
          src={url}
          alt={`Ảnh ${index + 1} của ${room.roomNumber}`}
          loading="lazy"
          onError={() => setFailedUrls((previous) => [...previous, url])}
          className="size-full object-cover"
        />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-2 text-sm text-slate-600">
          <Image size={22} aria-hidden="true" />
          {url ? 'Không tải được ảnh' : 'Chưa có ảnh'}
        </div>
      )}
      {urls.length > 1 && (
        <>
          <button
            type="button"
            aria-label={`Ảnh trước của ${room.roomNumber}`}
            onClick={() => setSelectedIndex((index + urls.length - 1) % urls.length)}
            className="absolute left-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-slate-950/80 text-white hover:bg-slate-950"
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`Ảnh tiếp theo của ${room.roomNumber}`}
            onClick={() => setSelectedIndex((index + 1) % urls.length)}
            className="absolute right-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-slate-950/80 text-white hover:bg-slate-950"
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
          <span aria-live="polite" className="absolute bottom-2.5 left-2.5 rounded-md bg-slate-950/90 px-2 py-1 text-xs text-white">
            Ảnh {index + 1}/{urls.length}
          </span>
        </>
      )}
    </div>
  );
}
