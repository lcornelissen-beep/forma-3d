export type LengthUnit = 'mm' | 'cm' | 'm';

const FACTOR: Record<LengthUnit, number> = { mm: 0.001, cm: 0.01, m: 1 };

/** A variable name: starts with a letter, then letters, digits or _ (umlauts allowed). */
export const IDENT = /^[a-zäöüß_][a-z0-9äöüß_]*/;

/** Names of all variables an expression refers to (lower case). */
export function referencedNames(input: string): string[] {
  const out: string[] = [];
  const re = /(^|[^a-z0-9äöüß_.,])([a-zäöüß_][a-z0-9äöüß_]*)/g;
  const s = input.toLowerCase();
  for (const m of s.matchAll(re)) {
    const name = m[2];
    if (name === 'mm' || name === 'cm' || name === 'm') continue;
    out.push(name);
  }
  return out;
}

export function isValidVariableName(name: string): boolean {
  const n = name.toLowerCase();
  return IDENT.test(n) && IDENT.exec(n)![0] === n && n !== 'm' && n !== 'cm' && n !== 'mm';
}

/**
 * Parses a length expression into meters.
 * Examples: "2,5", "2.5m", "250 mm", "1m + 20cm", "=3/2", "(2+1)*2".
 * Numbers without a unit use `defaultUnit`. The right side of * and / is a plain scalar.
 */
export function parseLength(input: string, defaultUnit: LengthUnit = 'm', vars: Record<string, number> = {}): number | null {
  const s = input.trim().replace(/^=/, '').toLowerCase();
  const lowerVars: Record<string, number> = {};
  for (const [k, v] of Object.entries(vars)) lowerVars[k.toLowerCase()] = v;
  if (!s) return null;
  let i = 0;
  const ws = () => {
    while (s[i] === ' ') i++;
  };

  function num(scalar: boolean): number | null {
    ws();
    const id = IDENT.exec(s.slice(i));
    if (id) {
      // variables are stored in meters; on the scalar side of * and / they count as plain numbers
      if (!(id[0] in lowerVars)) return null;
      i += id[0].length;
      return lowerVars[id[0]];
    }
    const m = /^(\d+(?:[.,]\d*)?|[.,]\d+)/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    const v = parseFloat(m[0].replace(',', '.'));
    if (scalar) return v;
    ws();
    const u = /^(mm|cm|m)(?![a-z])/.exec(s.slice(i));
    let f = FACTOR[defaultUnit];
    if (u) {
      f = FACTOR[u[1] as LengthUnit];
      i += u[0].length;
    }
    return v * f;
  }

  function factor(scalar: boolean): number | null {
    ws();
    const c = s[i];
    if (c === '-') {
      i++;
      const v = factor(scalar);
      return v === null ? null : -v;
    }
    if (c === '+') {
      i++;
      return factor(scalar);
    }
    if (c === '(') {
      i++;
      const v = expr(scalar);
      ws();
      if (s[i] !== ')') return null;
      i++;
      return v;
    }
    return num(scalar);
  }

  function term(scalar: boolean): number | null {
    let v = factor(scalar);
    if (v === null) return null;
    for (;;) {
      ws();
      const c = s[i];
      if (c !== '*' && c !== '/') return v;
      i++;
      const r = factor(true);
      if (r === null) return null;
      v = c === '*' ? v * r : r === 0 ? NaN : v / r;
    }
  }

  function expr(scalar: boolean): number | null {
    let v = term(scalar);
    if (v === null) return null;
    for (;;) {
      ws();
      const c = s[i];
      if (c !== '+' && c !== '-') return v;
      i++;
      const r = term(scalar);
      if (r === null) return null;
      v = c === '+' ? v + r : v - r;
    }
  }

  const v = expr(false);
  ws();
  if (v === null || i !== s.length || !Number.isFinite(v)) return null;
  return v;
}

/** Parses "4;3", "4 x 3" or "4×3" into one or two lengths (meters). */
export function parseDims(input: string, defaultUnit: LengthUnit = 'm'): number[] | null {
  const parts = input.split(/[;x×]/i).map((p) => p.trim());
  if (parts.length < 1 || parts.length > 2 || parts.some((p) => p === '')) return null;
  const values = parts.map((p) => parseLength(p, defaultUnit));
  if (values.some((v) => v === null)) return null;
  return values as number[];
}

export function formatLength(meters: number, unit: LengthUnit = 'm', lang = 'de'): string {
  const digits = unit === 'm' ? 2 : unit === 'cm' ? 1 : 0;
  const v = meters / FACTOR[unit];
  // millimetres: whole numbers stay whole, small parts keep up to two decimals (5,3 mm, not 5 mm)
  const nf = new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: unit === 'mm' ? 2 : digits,
  });
  return `${nf.format(Object.is(v, -0) ? 0 : v)} ${unit}`;
}

/** A volume (m³) in the cube of the display unit, e.g. "2.400 mm³" (small volumes keep three digits). */
export function formatVolume(m3: number, unit: LengthUnit = 'm', lang = 'de'): string {
  const v = m3 / (FACTOR[unit] * FACTOR[unit] * FACTOR[unit]);
  const digits = v >= 100 ? 0 : v >= 1 ? 2 : 3;
  const nf = new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: 0, maximumFractionDigits: digits });
  return `${nf.format(v)} ${unit}³`;
}

/** An area (m²) in the square of the display unit, e.g. "1.200 mm²". */
export function formatArea(m2: number, unit: LengthUnit = 'm', lang = 'de'): string {
  const digits = unit === 'm' ? 2 : unit === 'cm' ? 1 : 0;
  const v = m2 / (FACTOR[unit] * FACTOR[unit]);
  const nf = new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${nf.format(v)} ${unit}²`;
}
