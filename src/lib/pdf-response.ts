export function pdfResponse(pdf: Buffer, filename: string, inline = true): Response {
  return new Response(new Uint8Array(pdf), {
    headers: { 'content-type': 'application/pdf', 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(filename)}`, 'cache-control': 'no-store' },
  });
}
