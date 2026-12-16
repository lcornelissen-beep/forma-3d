import { describe, expect, it } from 'vitest';
import { decodeDoc, encodeDoc, sharedCode, shareUrl } from './share';
import { emptyDocument } from '../core/model';

describe('share link', () => {
  it('round-trips a model through the URL fragment', async () => {
    const doc = emptyDocument('Gartenhaus');
    doc.features = Array.from({ length: 40 }, (_, i) => ({ id: `r${i}`, type: 'rect' as const, name: `Rechteck ${i}`, x: i, y: 0, w: 1, h: 2 }));
    const code = await encodeDoc(doc);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    // repeated names compress well
    expect(code.length).toBeLessThan(JSON.stringify(doc).length / 2);
    const url = shareUrl('https://x.github.io/forma-3d/#old', code);
    expect(url.startsWith('https://x.github.io/forma-3d/#m=')).toBe(true);
    const back = await decodeDoc(sharedCode(new URL(url).hash)!);
    expect(back).toEqual(doc);
  });

  it('rejects broken links with a readable error', async () => {
    await expect(decodeDoc('kaputt!!')).rejects.toThrow('share.broken');
    expect(sharedCode('#view=1')).toBeNull();
  });
});
