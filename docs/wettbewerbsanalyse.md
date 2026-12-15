# Wettbewerbsanalyse

Stand: Dezember 2026. Ziel: Für jedes Programm festhalten, was Nutzer lieben (übernehmen) und was sie frustriert (ausmerzen), und daraus konkrete Entscheidungen für FORMA ableiten.

## Übersicht

| Programm | Zielgruppe | Lieben Nutzer | Frustriert Nutzer | FORMA-Entscheidung |
|---|---|---|---|---|
| SolidWorks | Maschinenbau | Feature-Baum, robuste Skizzen-Constraints, Baugruppen, Zeichnungsableitung, Konfigurationen | Überladene Ribbons, Dialog-Flut, Windows-only, Preis, kaputte Referenzen im Feature-Baum | Zeitleiste mit verständlichen, reparierbaren Fehlern; keine Dialoge, Werte direkt im Panel |
| AutoCAD | 2D, Bau | Präzise Eingabe, Befehlszeile, Objektfang, Layer, DWG | Veraltete UI, 3D umständlich, Befehle auswendig lernen | Maße jederzeit tippen; Befehlspalette mit Synonymen statt Pflicht-Kommandozeile; Fang-Marker mit Beschriftung |
| Autodesk Fusion | Produktdesign, Maker | Parametrik + Freiform (T-Splines), Timeline, integriertes Rendering | Träge, Online-Zwang, verschachtelte Workspaces, Lizenzwechsel | Ein Arbeitsbereich für alles; offline-fähig im Browser; Timeline als Kernkonzept |
| Onshape | Teams | Browser, Echtzeit-Kollaboration, Versionierung | Cloud-Abhängigkeit, Freiform schwach | Browser-first, aber lokal speicherbar; Kollaboration in Phase 9 |
| Rhino + Grasshopper | Design, Architektur | Bestes NURBS-Freiform, Präzision, visuelles Programmieren | Ohne Grasshopper nicht parametrisch, alte UI | NURBS/SubD in Phase 6, parametrisch von Anfang an |
| SketchUp | Architektur, Einsteiger | Push/Pull, Inference-Einrasten, sofort verständlich | Nur Netze, ungenaue Kurven, schwach bei Komplexität | Push/Pull als zentrales Werkzeug, aber auf exaktem Modell mit History |
| Shapr3D | Design, iPad | Ruhigste UI, Stift/Touch, direkte Modellierung, Lernkurve fast null | Weniger Tiefe bei Baugruppen und Zeichnungen | Schwebende, kontextabhängige UI; Tiefe über Phasen 7+ |
| Plasticity | Künstler, Konzeptdesign | Schnelle schöne Freiform, Fillets funktionieren | Keine Parametrik, keine technischen Zeichnungen | Robuste Fillets als Qualitätsziel des Geometrie-Kerns |
| Blender | Visualisierung | Cycles-Rendering, Modifikatoren, Geometry Nodes, kostenlos | Keine CAD-Präzision, Shortcut-Lernkurve | Pathtracer integriert (Phase 5); Shortcuts optional, alles auch per Klick/Palette |
| Revit / ArchiCAD | Architektur (BIM) | Bauteile mit Bedeutung, automatische Pläne/Schnitte, IFC | Starr, schwer, teuer, kaum Freiform | „BIM-light“: intelligente Bauteile, aber jede Form kann Bauteil werden (Phase 4) |
| Enscape / Twinmotion / D5 / Lumion | Visualisierung | Echtzeit-Rendering mit einem Klick, Vegetation, Walkthroughs | Separate Programme, Export-Ping-Pong | Drei Darstellungsstufen im selben Viewport, kein Export nötig |
| KeyShot / V-Ray | Produkt-/Archviz | Fotorealistische Materialien, Studio-Licht | Langsam, Zusatzkosten, extern | Material-Bibliothek per Drag-and-drop, progressiver Pathtracer |

## Die wichtigsten Erkenntnisse

1. **Einsteiger scheitern an der Navigation und am ersten Körper**, nicht an Profi-Funktionen. Deshalb ist das erste Werkzeug (Rechteck → Push/Pull → Maß tippen) perfektioniert, bevor weitere kommen.
2. **Profis wechseln nicht, wenn ihre Begriffe fehlen.** Die Befehlspalette kennt Synonyme aus SolidWorks, AutoCAD, Fusion, SketchUp und Blender.
3. **Fehler in der History sind der größte Frust in parametrischen Programmen.** FORMA meldet Fehler in Klartext direkt am Schritt, mit Lösungsvorschlag, und bricht nie das ganze Modell.
4. **Dialoge unterbrechen den Fluss.** Werte werden während der Aktion getippt oder im Panel geändert.
5. **Rendering gehört ins Programm.** Export in ein zweites Programm ist für Architekten der größte Zeitfresser.

## Offene Recherche (laufend ergänzen)

- Navigation-Presets im Detail (Maus-/Trackpad-Belegung je Programm)
- Umsteigerleitfäden: Begriffstabellen je Programm
- Usability-Tests mit echten Architekten und Konstrukteuren ab Phase 4
