import { useEffect, useRef, useState } from 'react';
import courtyard from './courtyard.webp';
import './ClusterBannerPhotos.css';

const slideDuration = 3000;
const refreshInterval = 60000;

function shuffle(photos: string[]) {
  const queue = [...photos];
  for (let last = queue.length - 1; last > 0; last -= 1) {
    const index = Math.floor(Math.random() * (last + 1));
    [queue[last], queue[index]] = [queue[index], queue[last]];
  }
  return queue;
}

export function ClusterBannerPhotos({ loadPhotos }: {
  loadPhotos: (signal: AbortSignal) => Promise<string[]>;
}) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [layers, setLayers] = useState({ current: courtyard, previous: '' });
  const visiblePhoto = useRef(courtyard);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      try {
        const next = [...new Set(await loadPhotos(controller.signal))].sort();
        if (!controller.signal.aborted) {
          setPhotos((current) => current.length === next.length && current.every((url, index) => url === next[index]) ? current : next);
        }
      } catch {
        // Keep the last successful list if the refresh fails.
      }
      if (!controller.signal.aborted) timer = window.setTimeout(refresh, refreshInterval);
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [loadPhotos]);

  useEffect(() => {
    let queue: string[] = [];
    const unavailable = new Set<string>();
    let slideTimer: number;
    let loadTimer: number;
    let preload: HTMLImageElement | undefined;

    function show(url: string) {
      if (url === visiblePhoto.current) return;
      const previous = visiblePhoto.current;
      visiblePhoto.current = url;
      setLayers({ current: url, previous });
    }

    function advance(delay: number) {
      if (!queue.length) queue = shuffle(photos.filter((url) => !unavailable.has(url)));
      const nextIndex = queue.findIndex((url) => url !== visiblePhoto.current);
      if (nextIndex < 0) {
        if (!photos.includes(visiblePhoto.current)) show(courtyard);
        return;
      }

      const [next] = queue.splice(nextIndex, 1);
      const pending = new Image();
      preload = pending;
      let ready = false;
      let due = false;

      function commit() {
        if (!ready || !due) return;
        show(next);
        advance(slideDuration);
      }

      function skip() {
        window.clearTimeout(loadTimer);
        window.clearTimeout(slideTimer);
        pending.onload = pending.onerror = null;
        unavailable.add(next);
        advance(delay);
      }

      slideTimer = window.setTimeout(() => {
        due = true;
        commit();
      }, delay);
      loadTimer = window.setTimeout(skip, 8000);
      pending.onload = () => {
        window.clearTimeout(loadTimer);
        ready = true;
        commit();
      };
      pending.onerror = skip;
      pending.src = next;
    }

    advance(photos.includes(visiblePhoto.current) ? slideDuration : 0);
    return () => {
      window.clearTimeout(slideTimer);
      window.clearTimeout(loadTimer);
      if (preload) preload.onload = preload.onerror = null;
    };
  }, [photos]);

  return (
    <div className="cluster-banner-photos" aria-hidden="true">
      {[layers.previous, layers.current].filter(Boolean).map((url) => (
        <img key={url} src={url} alt="" width={1536} height={1024}
          data-current={url === layers.current}
          data-transition={url === layers.current && Boolean(layers.previous)} />
      ))}
    </div>
  );
}
