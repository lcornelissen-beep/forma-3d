# Roadmap

| Phase | Inhalt | Status |
|---|---|---|
| 0 | Analyse, Design-System, Architektur | ✅ erste Fassung |
| 1 | Fundament: Viewport, Navigation, Raster, Auswahl, Undo/Redo, Befehlspalette, Speichern/Laden, Hell/Dunkel, DE/EN | ✅ |
| 1 | Erstes Werkzeug komplett: Rechteck → Push/Pull → Maß tippen → History ändern, mit Tutorial | ✅ |
| 2a | Linie/Linienzug (L), Kreis (C), Einrasten an End-/Mittelpunkten, Zentren, Achsen; Form schließen; Push/Pull für jede geschlossene Form | ✅ |
| 2b | Tangentiale Bögen im Linienzug (Tab) und Bogen-Werkzeug (A), Griffe zum Nachbearbeiten, Schnellmenü per Rechtsklick, Navigations-Voreinstellungen | ✅ |
| 2c | Zeichnen auf Deckflächen (Stapeln), Versetzen (O), Maße im Modell anklicken und ändern | ✅ |
| 2d | Spline, Trimmen, Ecken verrunden, Constraints (Solver), Zeichnen auf Seitenflächen, Layer, DXF | ⏭ als Nächstes |
| 3a | CAD-Kern OpenCascade (replicad) im Web-Worker: Aussparungen/Bohrungen von der Deckfläche, Kanten verrunden/fasen, STEP- und STL-Export | ✅ |
| 3b | Körper vereinen/abziehen/Schnittmenge (nachträglich umschaltbar), Variablen und Formeln in jedem Maßfeld (live verknüpft) | ✅ |
| 3c | Aushöhlen (Wandstärke), Spiegeln, Reihe, Kreismuster – als Schritte mit änderbarer Art, Anzahl und Abständen | ✅ |
| 3d | Einzelne Kanten anklicken und verrunden | später |
| 4 | Architektur: Geschosse, Wände, Türen, Fenster, Dächer, Treppen, Pläne, IFC | |
| 5 | Rendering: Materialien, Licht, Echtzeit-PBR, Pathtracer, Bild/Video | |
| 6 | Freiform: NURBS-Flächen, SubD, Analyse | |
| 7 | Zeichnungen & Baugruppen | |
| 8 | Hilfe-Center & Tutorials (laufend) | 🟡 Basis-Tutorial + Hilfe |
| 9 | Kollaboration & KI-Assistent | |

## Nächste konkrete Schritte (Phase 2d)

1. Skizzenecken verrunden (Radius an einer Ecke eines Linienzugs/Rechtecks)
2. Layer: Ebenen ein-/ausblenden, sperren, Farbe
3. DXF-Export (Grundriss) und -Import (Linien, Bögen, Kreise)
4. Constraint-Solver (PlaneGCS-WASM) evaluieren, danach Splines und Trimmen
5. Danach Phase 4 (Architektur: Wände, Türen, Fenster, Geschosse)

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
