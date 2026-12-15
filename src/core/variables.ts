import type { Feature, FormaDocument } from './model';
import { isValidVariableName, parseLength, referencedNames } from './units';

export interface VariableValues {
  values: Record<string, number>;
  /** variable id → reason */
  errors: Record<string, 'name' | 'duplicate' | 'expr'>;
}

/** Evaluates all variables in order; a variable may use the ones above it. Numbers without unit use the variable's unit. */
export function evalVariables(doc: FormaDocument): VariableValues {
  const values: Record<string, number> = {};
  const errors: VariableValues['errors'] = {};
  for (const v of doc.variables ?? []) {
    const key = v.name.toLowerCase();
    if (!isValidVariableName(v.name)) errors[v.id] = 'name';
    else if (key in values) errors[v.id] = 'duplicate';
    else {
      const n = parseLength(v.expr, v.unit, values);
      if (n === null || !Number.isFinite(n)) errors[v.id] = 'expr';
      else values[key] = n;
    }
  }
  return { values, errors };
}

export function usesVariables(expr: string, values: Record<string, number>): boolean {
  return referencedNames(expr).some((n) => n in values);
}

/** Re-evaluates every bound field (feature.params) with the current variables. Unresolvable bindings keep their last value. */
export function applyParams(doc: FormaDocument): FormaDocument {
  const { values } = evalVariables(doc);
  let changed = false;
  const features = doc.features.map((f) => {
    if (!('params' in f) || !f.params) return f;
    let next: Feature = f;
    for (const [key, p] of Object.entries(f.params)) {
      const v = parseLength(p.expr, p.unit, values);
      if (v === null || !Number.isFinite(v)) continue;
      if ((next as unknown as Record<string, number>)[key] !== v) {
        next = { ...next, [key]: v } as Feature;
        changed = true;
      }
    }
    return next;
  });
  return changed ? { ...doc, features } : doc;
}
