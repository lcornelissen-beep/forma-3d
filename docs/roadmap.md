# Roadmap

| Phase | Inhalt | Status |
|---|---|---|
| 0 | Analyse, Design-System, Architektur | ✅ erste Fassung |
| 1 | Fundament: Viewport, Navigation, Raster, Auswahl, Undo/Redo, Befehlspalette, Speichern/Laden, Hell/Dunkel, DE/EN | ✅ |
| 1 | Erstes Werkzeug komplett: Rechteck → Push/Pull → Maß tippen → History ändern, mit Tutorial | ✅ |
| 2a | Linie/Linienzug (L), Kreis (C), Einrasten an End-/Mittelpunkten, Zentren, Achsen; Form schließen; Push/Pull für jede geschlossene Form | ✅ |
| 2b | Tangentiale Bögen im Linienzug (Tab) und Bogen-Werkzeug (A), Griffe zum Nachbearbeiten, Schnellmenü per Rechtsklick, Navigations-Voreinstellungen | ✅ |
| 2c | Zeichnen auf Deckflächen (Stapeln), Versetzen (O), Maße im Modell anklicken und ändern | ✅ |
| 2d | Spline, Trimmen, Ecken verrunden, Constraints (Solver), Zeichnen auf Seitenflächen, Layer, DXF | |
| 3a | CAD-Kern OpenCascade (replicad) im Web-Worker: Aussparungen/Bohrungen von der Deckfläche, Kanten verrunden/fasen, STEP- und STL-Export | ✅ |
| 3b | Booleans zwischen Körpern (vereinen, abziehen, schneiden), Variablen/Formeln, Kanten einzeln wählen, Wandstärke (Shell) | ⏭ als Nächstes |
| 4 | Architektur: Geschosse, Wände, Türen, Fenster, Dächer, Treppen, Pläne, IFC | |
| 5 | Rendering: Materialien, Licht, Echtzeit-PBR, Pathtracer, Bild/Video | |
| 6 | Freiform: NURBS-Flächen, SubD, Analyse | |
| 7 | Zeichnungen & Baugruppen | |
| 8 | Hilfe-Center & Tutorials (laufend) | 🟡 Basis-Tutorial + Hilfe |
| 9 | Kollaboration & KI-Assistent | |

## Nächste konkrete Schritte (Phase 3b)

1. Booleans zwischen Körpern: vereinen, abziehen, schneiden (Kern-Operationen sind vorhanden)
2. Variablen und Formeln in jedem Maßfeld (z. B. `breite/2`)
3. Einzelne Kanten im Modell anklicken und verrunden
4. Wandstärke/Shell, Spiegeln, Muster
5. Danach Phase 2d (Spline, Trimmen, Constraints, Seitenflächen, Layer, DXF)

## Technik Phase 3a

- `src/kernel/`: `spec.ts` beschreibt einen Körper als reines JSON (Profil, Höhe, Aussparungen, Verrundungen), `occ.ts` baut ihn mit replicad/OpenCascade, `worker.ts` rechnet im Hintergrund, `client.ts` cacht Ergebnisse je Körper.
- Körper ohne Aussparung/Verrundung zeichnet der Viewport wie bisher sofort selbst; der Kern wird nur bei Bedarf geladen (22 MB WASM, einmalig).
- Kern-Fehler (z. B. Radius zu groß) erscheinen in der Zeitleiste wie alle anderen Fehler.
