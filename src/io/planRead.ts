/**
 * What the AI gets to read a building plan: the sheet as an overview image, the floor plan frame as
 * sharper tiles, optional section frames, the texts with their positions and the wall candidates.
 */
import type { BetaContentBlockParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type { DetectedWall } from './pdfplan';
import { planPoint, textLinesOutside, textsIn, wallCandidates, type PageText, type Rect, type ViewTitle } from './planRegions';

export interface RenderedTile {
  rect: Rect;
  /** JPEG data URL */
  image: string;
}

export interface PlanReadInput {
  name: string;
  scale: number;
  /** metres per PDF point */
  mpp: number;
  /** storey elevation for the walls (m) */
  elevation: number;
  wallHeight: number;
  plan: Rect;
  overview: string;
  planTiles: RenderedTile[];
  sections: RenderedTile[][];
  texts: PageText[];
  titles: ViewTitle[];
  /** wall candidates inside the plan frame, in toMeters coordinates */
  walls: DetectedWall[];
  /** only a few tool rounds per answer (Claude account inside claude.ai): build in big steps */
  fewRounds?: boolean;
}

const image = (dataUrl: string): BetaContentBlockParam => ({
  type: 'image',
  source: { type: 'base64', media_type: 'image/jpeg', data: dataUrl.slice(dataUrl.indexOf(',') + 1) },
});
const text = (t: string): BetaContentBlockParam => ({ type: 'text', text: t });
const m2 = (v: number) => v.toFixed(2);

export function planReadRequest(i: PlanReadInput): { question: string; attachments: BetaContentBlockParam[] } {
  const to = planPoint(i.plan, i.mpp);
  const size = to(i.plan.x1, i.plan.y0);
  const att: BetaContentBlockParam[] = [text(`Image: the whole sheet "${i.name}" (overview).`), image(i.overview)];
  i.planTiles.forEach((t, k) => {
    const a = to(t.rect.x0, t.rect.y1);
    const b = to(t.rect.x1, t.rect.y0);
    att.push(text(`Floor plan frame, tile ${k + 1} of ${i.planTiles.length}: x ${m2(a.x)} … ${m2(b.x)} m, y ${m2(a.y)} … ${m2(b.y)} m.`), image(t.image));
  });
  i.sections.forEach((tiles, s) =>
    tiles.forEach((t, k) => att.push(text(`Section frame ${s + 1}${tiles.length > 1 ? `, tile ${k + 1} of ${tiles.length}` : ''} (same scale; positions here are not plan coordinates).`), image(t.image))),
  );
  const inside = textsIn(i.texts, i.plan, i.mpp);
  att.push(text(`Texts inside the floor plan frame (x;y;text in plan metres):\n${inside.join('\n') || '(none: the plan may be a scan, read the images)'}`));
  const cands = wallCandidates(i.walls, i.plan, i.mpp);
  att.push(text(`Wall candidates from the drawn lines inside the frame (axis from → to in plan metres, t = thickness; may include hatching, furniture or frames, and may miss walls):\n${cands.join('\n') || '(none)'}`));
  const other = textLinesOutside(i.texts, [i.plan]);
  if (other) att.push(text(`Other text on the sheet (title block, notes, build-ups, section labels):\n${other}`));
  const views = i.titles.length ? `Views found on the sheet by their titles: ${i.titles.map((t) => t.label).join(', ')}.` : '';
  const question = [
    `Read this building plan and build it in FORMA as a 3D model.`,
    `Sheet "${i.name}", scale 1:${i.scale}. ${views}`,
    `The floor plan frame is ${m2(size.x)} × ${m2(size.y)} m. Coordinates are plan metres with the origin at the frame's top left corner, x to the right, y downwards: exactly FORMA's plan coordinates, so wall and opening positions can be used directly.`,
    `Steps:`,
    `1. Read the sheet in the professional order from your expert knowledge ("Reading any technical drawing"): title block (plan type, scale, unit, index), then name every view (Grundriss, Schnitte, Ansichten, details, lists), then from the sections the storey height, raw and finished levels (filled triangle = Rohbau, open triangle = Fertig), floor build-up, roof pitch, eaves and ridge heights, purlins and rafters (b/h, spacing).`,
    `   Cross-check: the dimension chains outside must add up to the total; wall thicknesses follow DIN 4172 (opening n·12.5+1, pier n·12.5−1); an opening "1,01 / 1,385" is width over height; BRH is the sill from the raw floor; the walking line of a stair starts with a circle and points upward. Say in one short sentence each what you read before you build it.`,
    `2. Build the exterior walls along their axis (closed wall, justify center, real thickness, height ${m2(i.wallHeight)} m unless the section says otherwise, elevation ${m2(i.elevation)} m), then the interior walls, then doors and windows from their notation (width over height, sill/BRH), then the floor slab, and the roof if this is the top storey. Use the texts with positions (dimension chains, room names) to place things exactly.`,
    i.fewRounds
      ? `3. You have only a few tool rounds, so keep thinking short and build in at most three rounds: (a) all walls with their doors and windows in ONE add_features call, (b) the slab and the roof in one add_features call, (c) run_command zoomFit. Do not wait for perfection: a good first model the user can correct beats running out of rounds.`
      : `3. Use one add_features call per step so the user can watch the house grow.`,
    `4. Finish with a short list: what you built, what you assumed, and what the user should check.`,
  ].join('\n');
  return { question, attachments: att };
}
