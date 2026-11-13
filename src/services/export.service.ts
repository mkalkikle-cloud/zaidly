import ExcelJS from 'exceljs';

export interface SheetSpec {
  name: string;
  columns: Array<{ header: string; key: string; width?: number; numFmt?: string }>;
  rows: Array<Record<string, unknown>>;
  title?: string;
}

/** RTL Excel workbook with Arabic headers, frozen header row, money number formats. */
export async function buildWorkbook(sheets: SheetSpec[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Forza Cars';
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31), { views: [{ rightToLeft: true, state: 'frozen', ySplit: s.title ? 2 : 1 }] });
    if (s.title) {
      ws.addRow([s.title]).font = { bold: true, size: 14 };
    }
    const header = ws.addRow(s.columns.map((c) => c.header));
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; });
    s.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = c.width ?? 16;
      if (c.numFmt) col.numFmt = c.numFmt;
    });
    for (const r of s.rows) ws.addRow(s.columns.map((c) => normalize(r[c.key])));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function normalize(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object' && v !== null && 'toFixed' in v && 'd' in v) return Number((v as { toString(): string }).toString());
  if (v instanceof Date) return v;
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'object') return JSON.stringify(v);
  return v;
}

export const MONEY_FMT = '#,##0.00';

export function fileResponse(buf: Buffer, filename: string, mime: string): Response {
  return new Response(new Uint8Array(buf), {
    headers: {
      'content-type': mime,
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'cache-control': 'no-store',
    },
  });
}
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
