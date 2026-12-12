import { readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';

/**
 * HTML → PDF with headless Chromium (correct Arabic shaping & RTL; prompt §2 requires this approach).
 * The Cairo font is embedded as base64 so rendering never depends on system fonts or the network.
 */
let browser: Promise<Browser> | null = null;

/** Serverless hosts (Vercel) have no system Chromium: use the packaged build from @sparticuz/chromium (D-47). */
async function launchOptions(): Promise<{ executablePath: string; args: string[] }> {
  if (process.env.VERCEL && !process.env.CHROMIUM_PATH) {
    const { default: serverless } = await import('@sparticuz/chromium');
    serverless.setGraphicsMode = false;
    return { executablePath: await serverless.executablePath(), args: [...serverless.args, '--font-render-hinting=none'] };
  }
  return { executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] };
}

function launch(): Promise<Browser> {
  if (!browser) {
    browser = launchOptions().then((o) => chromium.launch(o)).catch((e) => {
      browser = null;
      throw e;
    });
  }
  return browser;
}

let fontCss: string | null = null;
export function fontFaces(): string {
  if (fontCss) return fontCss;
  const dir = path.join(process.cwd(), 'node_modules/@fontsource/cairo/files');
  const f = (sub: string, w: number, range: string) =>
    `@font-face{font-family:'Cairo';font-style:normal;font-weight:${w};src:url(data:font/woff2;base64,${readFileSync(path.join(dir, `cairo-${sub}-${w}-normal.woff2`)).toString('base64')}) format('woff2');unicode-range:${range};}`;
  const AR = 'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0898-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC';
  const LAT = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
  fontCss = [f('arabic', 400, AR), f('arabic', 700, AR), f('latin', 400, LAT), f('latin', 700, LAT)].join('\n');
  return fontCss;
}

export async function htmlToPdf(html: string, opts: { landscape?: boolean } = {}): Promise<Buffer> {
  const b = await launch();
  const ctx = await b.newContext({ javaScriptEnabled: false });
  try {
    const page = await ctx.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    const pdf = await page.pdf({
      format: 'A4', landscape: !!opts.landscape, printBackground: true, margin: { top: '14mm', bottom: '16mm', left: '10mm', right: '10mm' },
      displayHeaderFooter: true, headerTemplate: '<div></div>',
      footerTemplate: `<div style="font-size:8px;width:100%;text-align:center;font-family:sans-serif;color:#666"><span class="pageNumber"></span> / <span class="totalPages"></span></div>`,
    });
    return Buffer.from(pdf);
  } finally {
    await ctx.close();
  }
}

export async function closeBrowser() {
  if (browser) (await browser).close().catch(() => undefined);
  browser = null;
}
