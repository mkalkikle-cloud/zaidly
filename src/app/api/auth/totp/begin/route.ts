import QRCode from 'qrcode';
import { route } from '@/lib/api';
import { beginTotpEnrollment } from '@/services/auth.service';

export const POST = route({}, async ({ actor }) => {
  const r = await beginTotpEnrollment(actor);
  return { secret: r.secret, qr: await QRCode.toDataURL(r.otpauth, { margin: 1, width: 220 }) };
});
