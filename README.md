# FORMA

Intuitives 3D-Zeichen-, Konstruktions- und Rendering-Programm im Browser.
Ziel: die Präzision von SolidWorks/AutoCAD, die Freiheit von Rhino/Plasticity, die Einfachheit von SketchUp/Shapr3D, die Architektur-Intelligenz von Revit und das Rendering von Enscape/Blender – in einem Programm.

> Status: **Phase 2e/8 (Skizzen-Bedingungen mit Solver, Trimmen, Zeichnen auf Seitenflächen; Hilfe-Center und Tutorials; Baugruppen, Stückliste, Explosionsansicht; technische Zeichnungen; SubD-Glätten, Zebra-Analyse; Kamerafahrten und Video-Export; Schnittebene, IFC-Export; Einzelkanten verrunden, Spline, Sweep, Drehkörper, Ausformen; fotorealistisches Rendern; Dächer, Treppen, Grundriss-SVG; Materialien, Sonnenstand, Bild-Export; Geschosse, Wände, Türen, Fenster, Decken; CAD-Kern mit Bohrungen, Verrundungen, Aushöhlen, Muster, Booleans, Variablen; Ebenen; DXF/STEP/STL)**. Siehe [docs/roadmap.md](docs/roadmap.md).

## Starten

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Unit-Tests (Vitest)
npx playwright test   # End-to-End-Test im Browser
npm run build      # Produktions-Build
```

## Was schon geht

- 3D-Ansicht mit unendlichem Raster, Achsen, Schatten, Navigation (Maus, Trackpad), Ansichten Oben/Vorne/Rechts/Iso, „Alles zeigen“
- **Linie/Linienzug** (L): Klick für Klick, Länge tippen, Klick auf den Startpunkt schließt die Form, Doppelklick/Esc beendet
- **Bogen** (A) bzw. **Tab** im Linienzug: tangentiale Bögen, z. B. für abgerundete Grundrisse
- **Rechteck** (R) und **Kreis** (C, Radius tippen)
- **Auf Flächen zeichnen**: Skizzen landen automatisch auf der Deckfläche unter der Maus (Geschosse stapeln)
- **Versetzen** (O): Kontur nach außen/innen versetzen, Abstand tippen (minus = innen)
- **Maße im Modell**: Auswahl zeigt Breite, Tiefe, Radius, Segmentlängen und Höhe; Klick auf ein Maß ändert es
- **Griffe**: ausgewählte Skizzen an Ecken, Punkten, Kreismitte und Radius ziehen, oder X;Y tippen
- **Schnellmenü** per Rechtsklick (ringförmig, kontextabhängig)
- **Navigations-Voreinstellungen** wie SolidWorks, Fusion, AutoCAD, Blender, SketchUp (Hilfe oder Strg+K)
- **Einrasten** an Raster, Endpunkten, Kantenmitten, Kreiszentren, Ursprung und parallel zu den Achsen (mit Hilfslinie); Umschalt = frei
- **Push/Pull** (P): jede geschlossene Form zu einem Körper extrudieren, Kreis-Seitenwand ändert den Radius, Deckfläche und Seitenflächen ziehen, Einrasten auf gleiche Höhe anderer Körper
- **Maße tippen** während jeder Aktion: `4;3`, `2,5`, `250 mm`, `1m + 20cm`, `=3/2`
- **Zeitleiste** (parametrische History) und **Eigenschaften**-Panel: Werte nachträglich ändern
- Unbegrenztes Rückgängig/Wiederherstellen, Autosave mit Wiederherstellung, Speichern/Öffnen (`.forma`), Export als GLB
- **Befehlspalette** (Strg+K) mit Synonymen aus anderen Programmen („Austragung“, „Extrude“ → Push/Pull)
- Hell/Dunkel, Deutsch/Englisch, Einheiten m/cm/mm
- Interaktives **Tutorial** beim ersten Start, Hilfe mit Tastenkürzeln (?)

## Projektstruktur

```
src/core/      Datenmodell, History, Einheiten, Store (ohne UI, voll getestet)
src/viewport/  Three.js-Viewport: Rendering, Picking, Einrasten, Push/Pull-Interaktion
src/app/       Befehlsregister (Palette, Shortcuts, Buttons nutzen dieselben Befehle)
src/ui/        React-Oberfläche
src/styles/    Design-Tokens und Styles
docs/          Analyse, Design-System, Architektur, Roadmap, Master-Prompt
.claude/agents Sub-Agenten für Claude Code
e2e/           Playwright-Tests
```

## Online ausprobieren

https://lcornelissen-beep.github.io/forma-3d/ (wird bei jedem Push auf main neu gebaut).

## Ausprobieren ohne Installation (GitHub Codespaces)

1. Auf GitHub im Repository auf den grünen Knopf **Code** klicken, Reiter **Codespaces**, dann **Create codespace on main**.
2. Etwa 2 bis 4 Minuten warten, bis alles installiert ist. FORMA öffnet sich danach von selbst in einem neuen Browser-Tab.
3. Öffnet sich kein Tab: unten im Reiter **Ports** bei „FORMA“ (5173) auf das Globus-Symbol klicken.

Den Codespace danach unter https://github.com/codespaces stoppen, damit keine Freistunden verbraucht werden.

## Lokal starten

Node.js 22 installieren (https://nodejs.org), dann im Projektordner: `npm ci`, `npm run build`, `npx vite preview` und http://localhost:4173 öffnen.
