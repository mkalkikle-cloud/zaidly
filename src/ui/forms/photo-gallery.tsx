'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Eye, EyeOff, Star, Upload, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../components/button';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '../components/card';
import { Checkbox, Select } from '../components/input';
import { useActor } from '../lib/actor-context';
import { api } from '../lib/api-client';
import { shrinkImage, batchBySize } from '../lib/shrink-image';
import { toast } from 'sonner';
import { cn } from '../lib/cn';

const STAGES: Array<[string, string]> = [['AUCTION', 'صور المزاد'], ['YARD', 'الساحة'], ['LOADING', 'التحميل في الحاوية'], ['AT_SEA_ARRIVAL', 'في البحر / الوصول'], ['PORT', 'الميناء'], ['DOMESTIC', 'الشحن الداخلي'], ['DELIVERY', 'التسليم']];
const STAGE_LABEL = Object.fromEntries(STAGES);
interface P { id: string; stage: string; visibleToCustomer: boolean; isMain: boolean; showOnContainerCars: boolean; ownerType: string }

export function PhotoGallery({ ownerType, ownerId }: { ownerType: 'ORDER' | 'CONTAINER'; ownerId: string }) {
  const actor = useActor();
  const canEdit = actor.can(ownerType === 'ORDER' ? 'ORDERS' : 'CONTAINERS', 'edit');
  const [data, setData] = useState<{ own: P[]; shared: P[] }>({ own: [], shared: [] });
  const [stage, setStage] = useState('AUCTION');
  const [visible, setVisible] = useState(true);
  const [uploading, setUploading] = useState(0);
  const [drag, setDrag] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const load = useCallback(() => api<{ own: P[]; shared: P[] }>('GET', `/api/photos?ownerType=${ownerType}&ownerId=${ownerId}`).then(setData).catch(() => undefined), [ownerType, ownerId]);
  useEffect(() => { load(); }, [load]);
  const all = [...data.own, ...data.shared];
  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    if (!list.length) return;
    setUploading(list.length);
    // shrink large photos, then send small batches so a weak connection does not lose a whole batch
    const ready = await Promise.all(list.map(shrinkImage));
    for (const batch of batchBySize(ready)) {
      const fd = new FormData();
      fd.append('ownerType', ownerType);
      fd.append('ownerId', ownerId);
      fd.append('stage', stage);
      fd.append('visibleToCustomer', String(visible));
      batch.forEach((f) => fd.append('files', f));
      let ok = false;
      for (let attempt = 0; attempt < 3 && !ok; attempt++) {
        try {
          const res = await fetch('/api/photos', { method: 'POST', body: fd });
          const j = await res.json();
          if (!res.ok) { toast.error(j.error?.message ?? 'فشل الرفع'); break; }
          ok = true;
        } catch {
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        }
      }
      if (!ok) toast.error('تعذر رفع بعض الصور بسبب الاتصال. أعد المحاولة.');
      setUploading((u) => Math.max(0, u - batch.length));
    }
    setUploading(0);
    load();
  };
  const patch = async (id: string, body: Record<string, unknown>) => {
    try { await api('PATCH', `/api/photos/${id}`, body); load(); } catch { toast.error('تعذر الحفظ'); }
  };
  return (
    <Card>
      <CardHeader><CardTitle>الصور ({all.length})</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {canEdit && (
          <div className={cn('flex flex-wrap items-center gap-2 rounded-md border-2 border-dashed p-3', drag && 'border-primary bg-red-50')}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}>
            <Select className="w-48" value={stage} onChange={(e) => setStage(e.target.value)} options={STAGES.map(([value, label]) => ({ value, label }))} />
            <Checkbox checked={visible} onChange={setVisible} label="تظهر للعميل" />
            <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} loading={uploading > 0}><Upload className="h-4 w-4" />اختيار صور</Button>
            <Button size="sm" variant="outline" onClick={() => camRef.current?.click()}><Camera className="h-4 w-4" />الكاميرا</Button>
            <span className="text-xs text-muted-foreground">أو اسحب الصور وأفلتها هنا. تُضغط تلقائياً (WebP).</span>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => e.target.files && upload(e.target.files)} />
            <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files && upload(e.target.files)} />
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {all.map((p, i) => (
            <div key={p.id} className="group relative overflow-hidden rounded-md border">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/photos/${p.id}?size=thumb`} alt={STAGE_LABEL[p.stage]} loading="lazy" className="aspect-square w-full cursor-zoom-in object-cover" onClick={() => setLightbox(i)} />
              <div className="absolute inset-x-0 top-0 flex justify-between p-1">
                <Badge tone="gray" className="text-[10px]">{STAGE_LABEL[p.stage]}</Badge>
                {p.isMain && <Badge tone="amber" className="text-[10px]">رئيسية</Badge>}
              </div>
              {p.ownerType !== ownerType && <Badge tone="blue" className="absolute bottom-1 right-1 text-[10px]">من الحاوية</Badge>}
              {canEdit && p.ownerType === ownerType && (
                <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1 bg-black/50 p-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                  <button title={p.visibleToCustomer ? 'إخفاء عن العميل' : 'إظهار للعميل'} className="rounded bg-white/90 p-1" onClick={() => patch(p.id, { visibleToCustomer: !p.visibleToCustomer })}>{p.visibleToCustomer ? <Eye className="h-4 w-4 text-emerald-700" /> : <EyeOff className="h-4 w-4" />}</button>
                  {ownerType === 'ORDER' && !p.isMain && <button title="تعيين كصورة رئيسية" className="rounded bg-white/90 p-1" onClick={() => patch(p.id, { isMain: true })}><Star className="h-4 w-4" /></button>}
                  {ownerType === 'CONTAINER' && <button title="عرض على سيارات الحاوية" className="rounded bg-white/90 px-1 text-[10px]" onClick={() => patch(p.id, { showOnContainerCars: !p.showOnContainerCars })}>{p.showOnContainerCars ? 'مشتركة' : 'خاصة'}</button>}
                  <DeletePhotoButton id={p.id} onDone={load} />
                </div>
              )}
              {!p.visibleToCustomer && <EyeOff className="absolute bottom-1 left-1 h-4 w-4 text-white drop-shadow" />}
            </div>
          ))}
        </div>
        {all.length === 0 && <p className="text-center text-sm text-muted-foreground">لا توجد صور.</p>}
      </CardContent>
      {lightbox !== null && all[lightbox] && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90" onClick={() => setLightbox(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/photos/${all[lightbox]!.id}`} alt="" className="max-h-[90vh] max-w-[95vw] object-contain" onClick={(e) => e.stopPropagation()} />
          <button className="absolute left-4 top-4 text-white" onClick={() => setLightbox(null)} aria-label="إغلاق"><X className="h-7 w-7" /></button>
          {lightbox > 0 && <button className="absolute right-4 text-white" onClick={(e) => { e.stopPropagation(); setLightbox(lightbox - 1); }} aria-label="السابقة"><ChevronRight className="h-10 w-10" /></button>}
          {lightbox < all.length - 1 && <button className="absolute left-4 text-white" onClick={(e) => { e.stopPropagation(); setLightbox(lightbox + 1); }} aria-label="التالية"><ChevronLeft className="h-10 w-10" /></button>}
        </div>
      )}
    </Card>
  );
}

function DeletePhotoButton({ id, onDone }: { id: string; onDone: () => void }) {
  return (
    <button title="حذف" className="rounded bg-white/90 p-1 text-red-700" onClick={async () => {
      const reason = prompt('سبب حذف الصورة؟');
      if (!reason || reason.trim().length < 3) return;
      try { await api('POST', '/api/recycle-bin', { op: 'delete', entityType: 'Photo', entityId: id, reason }); onDone(); } catch (e) { toast.error((e as Error).message); }
    }}><X className="h-4 w-4" /></button>
  );
}
