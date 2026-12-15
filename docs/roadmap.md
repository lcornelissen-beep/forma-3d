# Roadmap

| Phase | Inhalt | Status |
|---|---|---|
| 0 | Analyse, Design-System, Architektur | ✅ erste Fassung |
| 1 | Fundament: Viewport, Navigation, Raster, Auswahl, Undo/Redo, Befehlspalette, Speichern/Laden, Hell/Dunkel, DE/EN | ✅ |
| 1 | Erstes Werkzeug komplett: Rechteck → Push/Pull → Maß tippen → History ändern, mit Tutorial | ✅ |
| 2a | Linie/Linienzug (L), Kreis (C), Einrasten an End-/Mittelpunkten, Zentren, Achsen; Form schließen; Push/Pull für jede geschlossene Form | ✅ |
| 2b | Bogen, Spline, Trimmen/Versetzen, Constraints (Solver), Bemaßung, Layer, DXF | ⏭ als Nächstes |
| 3 | 3D-Volumen mit OpenCascade-WASM: beliebige Profile, Booleans, Fillets, Variablen, STEP/STL | |
| 4 | Architektur: Geschosse, Wände, Türen, Fenster, Dächer, Treppen, Pläne, IFC | |
| 5 | Rendering: Materialien, Licht, Echtzeit-PBR, Pathtracer, Bild/Video | |
| 6 | Freiform: NURBS-Flächen, SubD, Analyse | |
| 7 | Zeichnungen & Baugruppen | |
| 8 | Hilfe-Center & Tutorials (laufend) | 🟡 Basis-Tutorial + Hilfe |
| 9 | Kollaboration & KI-Assistent | |

## Nächste konkrete Schritte (Phase 2b)

1. Bogen-Werkzeug (3-Punkt und tangential) und Splines
2. Punkte von Linienzügen nachträglich ziehen (Griffe), Trimmen, Versetzen
3. Constraint-Solver (PlaneGCS-WASM) evaluieren: parallel, lotrecht, tangential, gleich, Maß
4. Skizzieren auf beliebigen Körperflächen (nicht nur Boden)
5. Kontext-Ring (Rechtsklick) einführen
6. Navigations-Presets (SolidWorks, AutoCAD, Blender, SketchUp)
7. Layer und DXF-Import/-Export
