import { describe, expect, it } from 'vitest';
import { planReadRequest } from './planRead';

describe('plan reading request', () => {
  it('sends the overview, the tiles with their extent, texts in plan metres and wall candidates', () => {
    const mpp = 0.01;
    const plan = { x0: 100, y0: 100, x1: 700, y1: 500 };
    const { question, attachments } = planReadRequest({
      name: 'DG.pdf',
      scale: 50,
      mpp,
      elevation: 2.8,
      wallHeight: 2.5,
      plan,
      overview: 'data:image/jpeg;base64,AAAA',
      planTiles: [
        { rect: { x0: 100, x1: 400, y0: 100, y1: 500 }, image: 'data:image/jpeg;base64,BBBB' },
        { rect: { x0: 400, x1: 700, y0: 100, y1: 500 }, image: 'data:image/jpeg;base64,CCCC' },
      ],
      sections: [[{ rect: { x0: 0, x1: 50, y0: 0, y1: 50 }, image: 'data:image/jpeg;base64,DDDD' }]],
      texts: [{ str: '3,01', x: 200, y: 400, h: 7 }, { str: 'Dachaufbau: Stehfalz', x: 900, y: 50, h: 7 }],
      titles: [{ kind: 'plan', label: 'Obergeschoss', x: 0, y: 0 }],
      walls: [{ a: { x: 1, y: -5 }, b: { x: 7, y: -5 }, thickness: 0.3 }],
    });
    const images = attachments.filter((b) => b.type === 'image');
    expect(images).toHaveLength(4);
    expect(images[0]).toMatchObject({ source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } });
    const all = JSON.stringify(attachments);
    expect(all).toContain('tile 2 of 2: x 3.00 … 6.00 m, y 0.00 … 4.00 m');
    expect(all).toContain('1.00;1.00;3,01');
    expect(all).toContain('0.00,0.00 → 6.00,0.00 t=0.30');
    expect(all).toContain('Dachaufbau: Stehfalz');
    expect(question).toContain('scale 1:50');
    expect(question).toContain('Obergeschoss');
    expect(question).toContain('6.00 × 4.00 m');
    expect(question).toContain('elevation 2.80 m');
  });
});
