'use client';
import { useState } from 'react';

export function TrackGallery({ token, photos }: { token: string; photos: Array<{ id: string; isMain: boolean }> }) {
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  if (!photos.length) return null;
  const cur = photos[i]!;
  return (
    <section className="overflow-hidden rounded-xl bg-white shadow-sm">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/track/${token}/photo/${cur.id}`} alt="صورة السيارة" className="aspect-video w-full cursor-zoom-in object-cover" onClick={() => setOpen(true)} />
      {photos.length > 1 && (
        <div className="flex gap-1 overflow-x-auto p-2">
          {photos.map((p, idx) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p.id} src={`/api/track/${token}/photo/${p.id}?size=thumb`} alt="" loading="lazy" onClick={() => setI(idx)} className={`h-14 w-20 flex-none cursor-pointer rounded object-cover ${idx === i ? 'ring-2 ring-red-700' : 'opacity-70'}`} />
          ))}
        </div>
      )}
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90" onClick={() => setOpen(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/track/${token}/photo/${cur.id}`} alt="" className="max-h-[90vh] max-w-[95vw] object-contain" />
        </div>
      )}
    </section>
  );
}
