# Architektur

## Schichten

```
UI (React)  ──►  Befehle (src/app/commands.ts)  ──►  Store (src/core/store.ts)
   ▲                                                   │ commit() = 1 Undo-Schritt
   │                                                   ▼
Viewport (Three.js)  ◄── rebuild(previewDoc) ◄──  Dokument (Feature-History)
```

- **Dokument** (`FormaDocument`): reine, serialisierbare Feature-Liste (`rect`, `pushpull`, später mehr). Das ist das Dateiformat.
- **Rebuild** (`rebuild()`): rechnet die History in Formen um. Wirft nie; Fehler werden pro Feature gemeldet und in der Zeitleiste angezeigt.
- **Draft** (`applyDraft()`): eine laufende Interaktion (Ziehen) wird als Funktion `Dokument → Dokument` beschrieben. Dieselbe Funktion erzeugt die Live-Vorschau und den Commit. So kann die Vorschau nie vom Ergebnis abweichen.
- **Store**: kleiner eigener Store mit `useSyncExternalStore`. Undo/Redo über unveränderliche Snapshots (bis 200 Schritte). Autosave nach jedem Commit: je Tab ein eigener Eintrag in IndexedDB (`src/io/autosave.ts`), kleine Modelle zusätzlich sofort in `localStorage`.
- **Viewport**: liest den Store, baut Szene neu, übersetzt Maus in Drafts (Raycasting, Einrasten, Achsprojektion).
- **Befehlsregister**: eine Liste für Palette, Shortcuts und Buttons, mit Synonymen.

## Technologiewahl

| Bereich | Jetzt (Phase 1) | Geplant | Begründung |
|---|---|---|---|
| Sprache | TypeScript (strict) | – | Typsicherheit für großes Projekt |
| UI | React 19 | – | Ökosystem, Fachkräfte, `useSyncExternalStore` |
| Build/Test | Vite, Vitest, Playwright | CI-Performance-Budgets | schnell, Standard |
| Rendering | Three.js, WebGL2, Shader-Raster | WebGPU-Renderer, progressiver Pathtracer (Phase 5) | Three.js unterstützt beides; WebGL2 läuft überall |
| Geometrie | Achsparallele Quader (genügt für Phase 1) | OpenCascade (WASM) für B-Rep/NURBS/STEP, Manifold für Mesh-Booleans, PlaneGCS als Skizzen-Solver, eigene SubD (Phase 3/6) | bewährte Kerne statt Eigenbau; laufen in Web Workern |
| BIM | – | eigenes Bauteilmodell + `web-ifc` (Phase 4) | IFC ist der offene Standard |
| Kollaboration | – | Yjs/CRDT (Phase 9) | Feature-Liste eignet sich gut für CRDT |
| Desktop | – | Tauri | klein, schnell, nutzt denselben Code |

## Wichtige Entscheidungen

1. **Feature-History als Dateiformat.** Parametrik ist kein Zusatz, sondern die Grundlage. Direktes Bearbeiten (Flächen ziehen) erzeugt ebenfalls History-Änderungen.
2. **Ein Draft-Konzept für alle Werkzeuge.** Neue Werkzeuge definieren nur `applyDraft` für ihren Typ und die Mausübersetzung.
3. **Geometrie wird ab Phase 3 in Worker ausgelagert.** Die API `rebuild(doc) → shapes` bleibt gleich, wird aber asynchron.
4. **Topological Naming**: Features referenzieren aktuell stabile Feature-IDs. Ab Phase 3 braucht es stabile Flächen-/Kanten-IDs (Ansatz wie bei FreeCAD 1.x / Onshape: Herkunfts-Historie pro Topologie-Element).
