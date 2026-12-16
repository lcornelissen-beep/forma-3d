import { describe, expect, it } from 'vitest';
import { COMMAND_GROUPS, commands, groupedCommands } from './commands';

describe('all functions, grouped', () => {
  it('every grouped id is a real command, and every command shows up once', () => {
    const ids = new Set(commands.map((c) => c.id));
    for (const g of COMMAND_GROUPS) for (const id of g.ids) expect(ids.has(id), id).toBe(true);
    const shown = groupedCommands().flatMap((g) => g.items.map((c) => c.id));
    expect(new Set(shown).size).toBe(shown.length);
    expect(shown.length).toBe(commands.length);
  });
});
