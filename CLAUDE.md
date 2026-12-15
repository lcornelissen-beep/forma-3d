# FORMA – Hinweise für Claude Code

- Gesamtvision und Arbeitsregeln: `docs/MASTER-PROMPT.md`. Aktueller Stand und nächste Schritte: `docs/roadmap.md`.
- Sub-Agenten liegen in `.claude/agents/` (CAD-Experte, UX/UI, Geometrie-Kern, Rendering, Frontend-Architektur, Architektur/BIM, Tutorials, QA, Usability).
- Jede Modelländerung läuft über `commit()` in `src/core/store.ts` (ein Undo-Schritt pro Commit). Live-Vorschau und Commit nutzen dieselbe Funktion `applyDraft()`.
- Neue Befehle immer in `src/app/commands.ts` registrieren (mit Synonymen), damit Palette, Shortcuts und Buttons konsistent bleiben.
- Alle UI-Texte in `src/i18n.ts`, immer Deutsch **und** Englisch.
- Farben, Abstände, Radien nur über Tokens aus `src/styles/tokens.css`.
- Vor dem Commit: `npm run typecheck && npm test`. Bei UI-Änderungen zusätzlich `npx playwright test` und Screenshots ansehen.
- Tests niemals deaktivieren oder überspringen, um grün zu werden.
