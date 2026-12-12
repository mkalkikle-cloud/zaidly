/**
 * Uploads must fit serverless request limits (Vercel: 4.5 MB per request, D-47).
 * Large phone photos are re-encoded in the browser before upload; PDFs and small files pass through untouched.
 */
export const REQUEST_BUDGET_BYTES = 4 * 1024 * 1024;
const SHRINK_ABOVE = 3 * 1024 * 1024;
const MAX_SIDE = 2560;

export async function shrinkImage(file: File): Promise<File> {
  if (file.size <= SHRINK_ABOVE || !file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    for (const q of [0.85, 0.75, 0.6]) {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', q));
      if (blob && blob.size <= SHRINK_ABOVE) return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
    }
  } catch {
    // The browser cannot decode this format (e.g. HEIC outside Safari): send the original.
  }
  return file;
}

/** Groups files into requests of at most `max` files and REQUEST_BUDGET_BYTES total. */
export function batchBySize(files: File[], max = 5): File[][] {
  const out: File[][] = [];
  let cur: File[] = [];
  let size = 0;
  for (const f of files) {
    if (cur.length && (cur.length >= max || size + f.size > REQUEST_BUDGET_BYTES)) {
      out.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(f);
    size += f.size;
  }
  if (cur.length) out.push(cur);
  return out;
}
