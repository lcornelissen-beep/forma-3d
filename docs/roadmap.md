# Roadmap

| Phase | Inhalt | Status |
|---|---|---|
| 0 | Analyse, Design-System, Architektur | ✅ erste Fassung |
| 1 | Fundament: Viewport, Navigation, Raster, Auswahl, Undo/Redo, Befehlspalette, Speichern/Laden, Hell/Dunkel, DE/EN | ✅ |
| 1 | Erstes Werkzeug komplett: Rechteck → Push/Pull → Maß tippen → History ändern, mit Tutorial | ✅ |
| 2 | 2D + Skizze: Linie, Polylinie, Kreis, Bogen, Spline, Constraints, Bemaßung, Layer, DXF | ⏭ als Nächstes |
| 3 | 3D-Volumen mit OpenCascade-WASM: beliebige Profile, Booleans, Fillets, Variablen, STEP/STL | |
| 4 | Architektur: Geschosse, Wände, Türen, Fenster, Dächer, Treppen, Pläne, IFC | |
| 5 | Rendering: Materialien, Licht, Echtzeit-PBR, Pathtracer, Bild/Video | |
| 6 | Freiform: NURBS-Flächen, SubD, Analyse | |
| 7 | Zeichnungen & Baugruppen | |
| 8 | Hilfe-Center & Tutorials (laufend) | 🟡 Basis-Tutorial + Hilfe |
| 9 | Kollaboration & KI-Assistent | |

## Nächste konkrete Schritte (Phase 2)

1. Skizzen-Datenmodell: Punkte, Linien, Bögen, Kreise auf einer Ebene (zunächst Boden, dann beliebige Flächen)
2. Linien-/Polylinien-Werkzeug mit Inference (parallel, lotrecht, Verlängerung, Mitte)
3. Geschlossene Konturen automatisch als Fläche erkennen → Push/Pull funktioniert auf jeder Kontur
4. Constraint-Solver (PlaneGCS-WASM) evaluieren
5. Kontext-Ring (Rechtsklick) einführen
6. Navigations-Presets (SolidWorks, AutoCAD, Blender, SketchUp)
