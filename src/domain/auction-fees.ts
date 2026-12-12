/**
 * US auction buyer fees used by the public cost calculator (owner decision D-43).
 *
 * The calculator always prices a LIVE online bid, and Copart always as UNSECURED payment
 * (owner request 12/12/2026), so only those columns are kept.
 *
 * - IAAI: official "Standard IAA Non-Licensed Buyer Fees" (iaai.com, buyer fee and online bid fee
 *   effective 4/11/2024, service fee $105 effective 1/10/2026, title handling $20).
 *   The EH&S/fuel surcharge has no published amount and is NOT included; storage is per branch.
 * - Copart: schedule published by auctionfeescalculator.com (third party, chosen by the owner);
 *   Copart shows its own schedule to members only.
 *
 * Each table row is [upper bound (exclusive), fee]. A bid at or above the last bound uses `pctAbove`.
 */
import { dec, round2, type DecimalLike, type Dec } from './money';

export type Auction = 'COPART' | 'IAAI';

interface FeeSchedule {
  buyer: Array<[number, string]>;
  pctAbove: string; // e.g. '0.125' = 12.5 %
  liveBid: Array<[number, string]>; // last row upper bound = Infinity
  fixed: Array<{ key: string; labelAr: string; usd: string }>;
  sourceAr: string;
}

export const COPART_FEES: FeeSchedule = {
  buyer: [
    [50, '27.50'], [100, '50'], [200, '90'], [300, '145'], [350, '150.50'], [400, '155'], [450, '192.50'], [500, '205'],
    [550, '227.50'], [600, '235'], [700, '270'], [800, '300'], [900, '325'], [1000, '355'], [1200, '415'], [1300, '445'],
    [1400, '470'], [1500, '485'], [1600, '500'], [1700, '525'], [1800, '540'], [2000, '565'], [2400, '620'], [2500, '650'],
    [3000, '700'], [3500, '825'], [4000, '920'], [4500, '935'], [5000, '1000'], [6000, '1025'], [7000, '1050'], [8000, '1075'],
    [10000, '1100'], [15000, '1250'],
  ],
  pctAbove: '0.125',
  liveBid: [[100, '0'], [500, '49'], [1000, '59'], [1500, '79'], [2000, '89'], [4000, '99'], [6000, '109'], [8000, '139'], [Infinity, '149']],
  fixed: [
    { key: 'gate', labelAr: 'رسوم البوابة', usd: '95' },
    { key: 'environmental', labelAr: 'رسوم البيئة', usd: '15' },
    { key: 'title', labelAr: 'رسوم أوراق الملكية', usd: '20' },
  ],
  sourceAr: 'حسب حاسبة رسوم Copart (auctionfeescalculator.com)',
};

export const IAAI_FEES: FeeSchedule = {
  buyer: [
    [50, '25'], [100, '45'], [200, '80'], [300, '130'], [350, '137.50'], [400, '145'], [450, '175'], [500, '185'],
    [550, '205'], [600, '210'], [700, '240'], [800, '270'], [900, '295'], [1000, '320'], [1200, '375'], [1300, '395'],
    [1400, '410'], [1500, '430'], [1600, '445'], [1700, '465'], [1800, '485'], [2000, '510'], [2400, '535'], [2500, '570'],
    [3000, '610'], [3500, '655'], [4000, '705'], [4500, '725'], [5000, '750'], [5500, '775'], [6000, '800'], [6500, '825'],
    [7000, '845'], [7500, '880'], [8000, '900'], [8500, '925'], [10000, '945'], [15000, '1000'],
  ],
  pctAbove: '0.075',
  liveBid: [[100, '0'], [500, '50'], [1000, '65'], [1500, '85'], [2000, '95'], [4000, '110'], [6000, '125'], [8000, '145'], [Infinity, '160']],
  fixed: [
    { key: 'service', labelAr: 'رسوم الخدمة', usd: '105' },
    { key: 'title', labelAr: 'رسوم أوراق الملكية', usd: '20' },
  ],
  sourceAr: 'جدول IAAI الرسمي — مشتري بدون رخصة',
};

export const FEE_SCHEDULES: Record<Auction, FeeSchedule> = { COPART: COPART_FEES, IAAI: IAAI_FEES };

function tier(rows: Array<[number, string]>, bid: Dec): string | null {
  for (const [upper, fee] of rows) if (bid.lt(upper)) return fee;
  return null;
}

export interface FeeLine { key: string; labelAr: string; usd: string }

/** Auction fees for a winning live bid. A bid of 0 costs nothing. */
export function auctionFees(auction: Auction, bidUsd: DecimalLike): { lines: FeeLine[]; totalUsd: string; sourceAr: string } {
  const s = FEE_SCHEDULES[auction];
  const bid = dec(bidUsd);
  if (bid.lte(0)) return { lines: [], totalUsd: '0.00', sourceAr: s.sourceAr };
  const buyer = tier(s.buyer, bid) ?? round2(bid.times(s.pctAbove)).toFixed(2);
  const live = tier(s.liveBid, bid) ?? '0';
  const lines: FeeLine[] = [
    { key: 'buyer', labelAr: 'رسوم المشتري', usd: dec(buyer).toFixed(2) },
    { key: 'liveBid', labelAr: 'رسوم المزايدة المباشرة', usd: dec(live).toFixed(2) },
    ...s.fixed.map((f) => ({ ...f, usd: dec(f.usd).toFixed(2) })),
  ];
  const total = lines.reduce((a, l) => a.plus(l.usd), dec(0));
  return { lines, totalUsd: total.toFixed(2), sourceAr: s.sourceAr };
}
