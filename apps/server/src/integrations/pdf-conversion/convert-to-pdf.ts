const TIMEOUT_MS = 60_000;

/** Converts an Office file with the LibreOffice route of Gotenberg. */
export async function convertToPdf(
  gotenbergUrl: string,
  data: Buffer,
  fileName: string,
): Promise<Buffer> {
  const form = new FormData();
  form.append('files', new Blob([new Uint8Array(data)]), fileName);

  const response = await fetch(`${gotenbergUrl}/forms/libreoffice/convert`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Gotenberg responded with ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}
