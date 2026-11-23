/**
 * Normalises a phone number for wa.me links (digits only, international format, no "+").
 * Libyan local numbers are written 09XXXXXXXX (or 9XXXXXXXX) → 2189XXXXXXXX; "00" and "+" prefixes are dropped.
 */
export function toWhatsAppNumber(phone: string | null | undefined): string {
  let p = (phone ?? '').replace(/\D/g, '');
  if (p.startsWith('00')) p = p.slice(2);
  if (/^0\d{9}$/.test(p)) p = `218${p.slice(1)}`;
  else if (/^9\d{8}$/.test(p)) p = `218${p}`;
  return p;
}
