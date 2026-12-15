# Roadmap

| Phase | Inhalt | Status |
|---|---|---|
| 0 | Analyse, Design-System, Architektur | ✅ erste Fassung |
| 1 | Fundament: Viewport, Navigation, Raster, Auswahl, Undo/Redo, Befehlspalette, Speichern/Laden, Hell/Dunkel, DE/EN | ✅ |
| 1 | Erstes Werkzeug komplett: Rechteck → Push/Pull → Maß tippen → History ändern, mit Tutorial | ✅ |
| 2a | Linie/Linienzug (L), Kreis (C), Einrasten an End-/Mittelpunkten, Zentren, Achsen; Form schließen; Push/Pull für jede geschlossene Form | ✅ |
| 2b | Tangentiale Bögen im Linienzug (Tab) und Bogen-Werkzeug (A), Griffe zum Nachbearbeiten, Schnellmenü per Rechtsklick, Navigations-Voreinstellungen | ✅ |
| 2c | Zeichnen auf Deckflächen (Stapeln), Versetzen (O), Maße im Modell anklicken und ändern | ✅ |
| 2d | Skizzenecken abrunden (Eckenradius), Ebenen/Layer (aus-/einblenden, sperren, aktive Ebene), DXF-Export (R12, mm) und -Import (Linien/Bögen werden zu Linienzügen verbunden) | ✅ |
| 2e | Constraints (Solver), Splines, Trimmen, Zeichnen auf Seitenflächen | später |
| 3a | CAD-Kern OpenCascade (replicad) im Web-Worker: Aussparungen/Bohrungen von der Deckfläche, Kanten verrunden/fasen, STEP- und STL-Export | ✅ |
| 3b | Körper vereinen/abziehen/Schnittmenge (nachträglich umschaltbar), Variablen und Formeln in jedem Maßfeld (live verknüpft) | ✅ |
| 3c | Aushöhlen (Wandstärke), Spiegeln, Reihe, Kreismuster – als Schritte mit änderbarer Art, Anzahl und Abständen | ✅ |
| 3d | Einzelne Kanten anklicken und verrunden | später |
| 4 | Architektur: Geschosse, Wände, Türen, Fenster, Dächer, Treppen, Pläne, IFC | ⏭ als Nächstes |
| 5 | Rendering: Materialien, Licht, Echtzeit-PBR, Pathtracer, Bild/Video | |
| 6 | Freiform: NURBS-Flächen, SubD, Analyse | |
| 7 | Zeichnungen & Baugruppen | |
| 8 | Hilfe-Center & Tutorials (laufend) | 🟡 Basis-Tutorial + Hilfe |
| 9 | Kollaboration & KI-Assistent | |

## Nächste konkrete Schritte (Phase 4a Architektur)

1. Wand-Werkzeug (W): Wandachse als Linienzug klicken, Dicke und Höhe tippen; Ecken werden sauber verschnitten
2. Türen und Fenster als Öffnungen in Wänden (Breite, Höhe, Brüstung), per Klick auf die Wand
3. Geschosse: Höhe je Geschoss, aktives Geschoss bestimmt Zeichenebene, andere Geschosse abblendbar
4. Danach: Decken/Bodenplatten aus Räumen, Dächer, Treppen

## Technik Phase 3a

- `src/kernel/`: `spec.ts` beschreibt einen Körper als reines JSON (Profil, Höhe, Aussparungen, Verrundungen), `occ.ts` baut ihn mit replicad/OpenCascade, `worker.ts` rechnet im Hintergrund, `client.ts` cacht Ergebnisse je Körper.
- Körper ohne Aussparung/Verrundung zeichnet der Viewport wie bisher sofort selbst; der Kern wird nur bei Bedarf geladen (22 MB WASM, einmalig).
- Kern-Fehler (z. B. Radius zu groß) erscheinen in der Zeitleiste wie alle anderen Fehler.

## Technik Phase 3b

- `BooleanFeature {op, target, tool}`: der Werkzeug-Körper verschwindet aus der Körperliste und hängt am Ziel (`SolidShape.booleans`), der Kern rechnet fuse/cut/intersect. Löschen eines der Körper löscht die Verknüpfung mit.
- Variablen: `doc.variables` (Name, Ausdruck, Einheit), Bindungen je Feld in `feature.params`. Die Features speichern weiterhin Zahlen; `applyParams()` rechnet gebundene Felder bei jeder Variablen-Änderung in einem Commit neu. Eine getippte Zahl löst die Bindung.

## Technik Phase 3c

- `ShellFeature` und `PatternFeature` hängen wie Verrundungen am Körper (`SolidShape.shells/patterns`). Reihenfolge im Kern: Verrundungen → Aushöhlen → Aussparungen → Booleans → Muster.
- Muster/Spiegeln kopieren den fertigen Körper und vereinen die Kopien mit ihm (ein Körper, ein Export-Teil).

## Technik Phase 2d

- `cornerRadius` an Rechteck/Linienzug: `chainOf()` liefert die verrundete Kontur (Punkte + Bulges) für Anzeige (`outlineOf`) und Kern (`profileOf`). Gerundete Rechtecke haben keine `box` (kein Seitenflächen-Push).
- Ebenen: `doc.layers`, `feature.layer` an Skizzen; Körper folgen der Ebene ihrer Profilskizze (`layerState`). Aktive Ebene ist App-Zustand, nicht Teil des Dokuments.
- `src/io/dxf.ts`: Export R12 mit POLYLINE/VERTEX-Bulges, Y gespiegelt (DXF y nach oben). Import liest LINE/ARC/CIRCLE/LWPOLYLINE/POLYLINE, `$INSUNITS` (ohne Angabe: mm).
