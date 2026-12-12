import 'server-only';
import { getSetting } from '@/services/settings.service';
import { toWhatsAppNumber } from '@/domain/phone';

export interface SiteCompany { nameAr: string; address: string; phones: string[]; whatsapp: string; whatsappUrl: string; email: string | null }

/** Company contact details for the public website, from الإعدادات ← بيانات الشركة. */
export async function siteCompany(): Promise<SiteCompany> {
  const p = await getSetting<{ nameAr?: string; address?: string; phones?: string[]; whatsapp?: string; email?: string }>('company.profile');
  const phones = (p.phones ?? []).filter(Boolean);
  const whatsapp = p.whatsapp || phones[0] || '';
  return { nameAr: p.nameAr || 'زايدلي', address: p.address || '', phones, whatsapp, whatsappUrl: `https://wa.me/${toWhatsAppNumber(whatsapp)}`, email: p.email || null };
}
