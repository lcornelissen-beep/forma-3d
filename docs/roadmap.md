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
| 3 | 3D-Volumen mit OpenCascade-WASM: beliebige Profile, Booleans, Fillets, Variablen, STEP/STL | |
| 4 | Architektur: Geschosse, Wände, Türen, Fenster, Dächer, Treppen, Pläne, IFC | |
| 5 | Rendering: Materialien, Licht, Echtzeit-PBR, Pathtracer, Bild/Video | |
| 6 | Freiform: NURBS-Flächen, SubD, Analyse | |
| 7 | Zeichnungen & Baugruppen | |
| 8 | Hilfe-Center & Tutorials (laufend) | 🟡 Basis-Tutorial + Hilfe |
| 9 | Kollaboration & KI-Assistent | |

## Nächste konkrete Schritte (Phase 2d)

1. Splines und 3-Punkt-Bogen
2. Trimmen und Verrunden von Skizzenecken
3. Constraint-Solver (PlaneGCS-WASM) evaluieren: parallel, lotrecht, tangential, gleich, Maß
4. Skizzieren auf Seitenflächen (beliebige Ebenen) – braucht den neuen Geometrie-Kern (Phase 3)
5. Layer und DXF-Import/-Export
6. Danach: Phase 3 mit OpenCascade-WASM (Booleans, Fillets, STEP)
