/**
 * Saving files. In the browser a download link; inside claude.ai (where links with `download` are
 * blocked) the platform's `downloads` capability, which only takes some file types: a FORMA file is
 * saved as .forma.json, other types it does not take go into a .zip.
 */
import { cap, inClaude } from './claudeHost';
import { zipStore } from '../io/threemf';

type Downloads = { save(o: { filename: string; data: string | Blob | ArrayBuffer }): Promise<unknown> };

/** Extensions the claude.ai download accepts. */
const ALLOWED = new Set('gif png jpg jpeg webp mp4 webm mov txt json md docx pptx epub csv ttf html svg pdf xlsx zip fig ics mp3 m4a tif tiff otf woff2 psd ai sketch step stp stl'.split(' '));

/** Name and data as the claude.ai download takes them. */
export async function forClaude(data: string | Blob | ArrayBuffer, name: string): Promise<{ filename: string; data: string | Blob | ArrayBuffer }> {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (ALLOWED.has(ext)) return { filename: name, data };
  if (ext === 'forma') return { filename: `${name}.json`, data };
  const bytes =
    typeof data === 'string' ? new TextEncoder().encode(data) : data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : new Uint8Array(data);
  const zip = zipStore([{ name, data: bytes }]);
  return { filename: `${name.slice(0, name.lastIndexOf('.')) || name}.zip`, data: zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer };
}

/** Saves a file for the user. */
export function saveFile(data: string | Blob | ArrayBuffer, name: string, type = 'application/octet-stream'): void {
  if (inClaude()) {
    void (async () => {
      const d = await cap<Downloads>('downloads');
      if (!d) return;
      await d.save(await forClaude(data, name)).catch(() => undefined);
    })();
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
