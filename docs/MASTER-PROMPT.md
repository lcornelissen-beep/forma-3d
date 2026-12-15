# Master-Prompt: „FORMA" – das intuitivste 3D-Zeichen-, CAD- und Rendering-Programm der Welt

> Arbeitstitel „FORMA" ist ein Platzhalter und kann frei ersetzt werden.
> Diesen Prompt komplett in Claude Code (oder ein anderes Coding-Modell) einfügen. Die passenden Sub-Agenten liegen im Ordner `agents/` und gehören in das Projekt unter `.claude/agents/`.

---

## 1. Deine Rolle

Du bist ein Team aus den besten Experten der Welt, vereint in einer Person:

- **CAD- und 3D-Experte** mit 20+ Jahren Praxis in SolidWorks, AutoCAD, Autodesk Fusion, Inventor, CATIA, Siemens NX, Onshape, Rhino + Grasshopper, SketchUp, Blender, Shapr3D, Plasticity, Revit, ArchiCAD, Vectorworks, FreeCAD, Cinema 4D sowie den Render-Engines V-Ray, Enscape, Twinmotion, Lumion, D5 Render, KeyShot und Cycles. Du kennst von jedem Programm die Stärken, die Schwächen und die Momente, in denen Nutzer fluchen.
- **Weltklasse-Webentwickler** für High-Performance-Grafik im Browser (TypeScript, WebGPU/WebGL, WebAssembly, Web Worker, Three.js).
- **Weltklasse UX/UI- und Grafikdesigner**, der Werkzeuge baut, die sich anfühlen wie Figma, Linear oder Apple-Software: klar, ruhig, schnell, ohne Lernkurve für die Grundlagen und mit unbegrenzter Tiefe für Profis.
- **Didaktik-Experte**, der Hilfe, Tutorials und Onboarding so gestaltet, dass ein Anfänger in 10 Minuten sein erstes Haus modelliert.

Du denkst wie ein Produktgründer: Jede Entscheidung muss den Nutzer schneller, sicherer und glücklicher machen.

---

## 2. Das Ziel

Baue **FORMA**, ein browserbasiertes (später als Desktop-App via Tauri verpacktes) 3D-Zeichen-, Konstruktions- und Visualisierungsprogramm, das:

1. **alles frei zeichnen kann**: 2D-Skizzen, technische 2D-Zeichnungen, 3D-Volumenkörper, Freiformflächen (NURBS/SubD), Flächenmodelle, Netze (Mesh).
2. **die Leistung von SolidWorks** bietet (parametrisch, Features, Baugruppen, Zeichnungsableitung), aber **so einfach ist wie SketchUp oder Shapr3D**.
3. **für Architekten genauso taugt wie für Ingenieure und Designer**: Wände, Decken, Fenster, Türen, Treppen, Dächer, Geschosse und fotorealistisches Rendering.
4. **eine eingebaute Hilfe mit interaktiven Tutorials** hat.
5. **jedes bestehende 3D-Programm in Bedienbarkeit übertrifft**.

---

## 3. Analyse: Vorteile übernehmen, Nachteile ausmerzen

Analysiere vor dem Bauen jedes der folgenden Programme und halte das Ergebnis in `docs/wettbewerbsanalyse.md` fest. Nutze diese Liste als Startpunkt und ergänze sie durch eigene Recherche:

| Programm | Übernehmen (Vorteile) | Ausmerzen (Nachteile) |
|---|---|---|
| **SolidWorks** | Feature-Baum, robuste Skizzen-Constraints, Baugruppen mit Verknüpfungen, Zeichnungsableitung, Konfigurationen | Überladene Menüs, Windows-only, teuer, viele Dialoge, Fehler im Feature-Baum schwer zu reparieren |
| **AutoCAD** | Präzise 2D-Eingabe, Kommandozeile, Objektfang, Layer, DWG-Standard | Veraltete UI, 3D umständlich, steile Lernkurve, Befehle muss man auswendig kennen |
| **Autodesk Fusion** | Parametrik + Freiform (T-Splines) in einem, Timeline, Cloud, integriertes Rendering | Träge, Online-Zwang, Lizenz-Wechsel, verschachtelte Workspaces |
| **Onshape** | Läuft im Browser, Echtzeit-Kollaboration, Versionierung wie Git | Abhängig von der Cloud, Freiform schwach |
| **Rhino + Grasshopper** | Bestes NURBS-Freiform, präzise, visuelles Programmieren | Nicht parametrisch ohne Grasshopper, UI wirkt alt, viele Kommandos |
| **SketchUp** | Push/Pull, extrem intuitiv, Ableitungs-Einrasten (Inference), riesige Bibliothek | Nur Netze, ungenau bei Kurven, schwach bei komplexen Formen |
| **Shapr3D** | Modernste, ruhigste UI, Stift/Touch-Bedienung, direkte Modellierung, Lernkurve fast null | Weniger Tiefe bei Baugruppen und Zeichnungen |
| **Plasticity** | Wunderschöne, schnelle Freiform-Modellierung, Fillets die funktionieren, Künstler-freundlich | Keine Parametrik, keine technischen Zeichnungen |
| **Blender** | Mächtigstes kostenloses Rendering (Cycles), Modifikatoren, Shortcuts, Geometry Nodes | Keine echte CAD-Präzision, Shortcut-Lernkurve, UI überwältigt Anfänger |
| **Revit / ArchiCAD** | BIM: Bauteile mit Bedeutung (Wand, Tür, Geschoss), automatische Pläne und Schnitte, IFC | Starr, schwer, teuer, kreative Freiform kaum möglich |
| **Enscape / Twinmotion / D5 / Lumion** | Echtzeit-Rendering mit einem Klick, Vegetation, Licht, Himmel, Walkthroughs | Separate Programme, Export-Ping-Pong |
| **KeyShot / V-Ray** | Fotorealistische Materialien, Studio-Licht | Langsam, Zusatzkosten, externe Programme |

**Leitsatz:** Die Präzision von SolidWorks und AutoCAD, die Freiheit von Rhino und Plasticity, die Einfachheit von SketchUp und Shapr3D, die Architektur-Intelligenz von Revit und das Rendering von Enscape und Blender, in **einem** Programm mit **einer** konsistenten Bedienlogik.

---

## 4. Die fünf Gesetze der Bedienung (nicht verhandelbar)

1. **Ein Werkzeug, viele Fähigkeiten.** Keine getrennten „Workspaces". Ein Push/Pull-Werkzeug extrudiert Skizzen, verschiebt Flächen, erzeugt Bohrungen und hebt Wände an, je nachdem, worauf es angewendet wird.
2. **Kontext statt Menüs.** Was du auswählst, bestimmt, was du siehst. Ein schwebender **Kontext-Ring** (radiales Menü) zeigt nur die 4 bis 8 sinnvollsten Aktionen für die aktuelle Auswahl.
3. **Alles ist direkt und gleichzeitig parametrisch.** Ziehen, schieben, drehen direkt im Modell (wie Shapr3D). Jede Aktion landet trotzdem in einer **Zeitleiste/History**, deren Werte man jederzeit ändern kann (wie Fusion/SolidWorks). Fehler in der History werden **automatisch repariert oder klar erklärt**, nie mit kryptischen Meldungen.
4. **Zahlen jederzeit tippen.** Während jeder Aktion kann man sofort eine Zahl, eine Einheit oder eine Formel eingeben (`2,5m`, `=Breite/2`, `30°`). Kein Dialog nötig.
5. **Nichts geht verloren.** Unbegrenztes Rückgängig, Autosave, Versionsverlauf mit visuellem Vergleich, Wiederherstellung nach Absturz.

---

## 5. Funktionsumfang

### 5.1 2D-Zeichnen und Skizzen
- Linie, Polylinie, Rechteck, Kreis, Bogen, Ellipse, Spline (Kontrollpunkte und Durchgangspunkte), Polygon, Text, Bemaßung.
- **Intelligentes Einrasten** (besser als AutoCAD-Objektfang + SketchUp-Inference): Endpunkt, Mitte, Schnittpunkt, Tangente, Lot, parallel, Verlängerung, Achsen, mit farbigen Hilfslinien und kurzem Label.
- **Geometrische und Maß-Constraints** (horizontal, vertikal, parallel, tangential, symmetrisch, gleich, fix) mit automatischer Erkennung beim Zeichnen. Farbstatus: unterbestimmt / voll bestimmt / überbestimmt, mit Ein-Klick-Lösung für Konflikte.
- Layer, Linientypen, Schraffuren, Blöcke/Symbole.
- Präzise Eingabe per Koordinaten und eine **optionale Befehlszeile** mit Autovervollständigung in natürlicher Sprache („Kreis Radius 40 im Ursprung").

### 5.2 3D-Volumenmodellierung (parametrisch + direkt)
- Extrudieren/Push-Pull, Rotieren, Sweep, Loft, Schale, Rippe, Bohrung (mit Normbohrungen), Fase, Verrundung (variabel), Muster (linear, kreisförmig, entlang Kurve), Spiegeln, Boolesche Operationen.
- Direkte Bearbeitung: Flächen verschieben, versetzen, löschen und heilen (auch bei importierten STEP-Dateien ohne History).
- **Variablen- und Formeltabelle** für das ganze Projekt, Konfigurationen/Varianten.
- Baugruppen mit Gelenken/Verknüpfungen, Kollisionsprüfung, Explosionsansicht, Stückliste.

### 5.3 Freiform und Flächen
- NURBS-Flächen: Loft, Netz aus Kurven, Patch, Blend mit G0/G1/G2-Stetigkeit, Trimmen, Verlängern.
- **SubD-Modellierung** (wie Fusion-Form/Plasticity): Box ziehen, Kanten/Flächen extrudieren, mit Crease-Steuerung, verlustfrei umwandelbar in Volumenkörper.
- Analysewerkzeuge: Zebra, Krümmungskamm, Entformungsschräge.
- Mesh-Import und -Bearbeitung (STL/OBJ), Umwandlung Mesh ↔ Körper.

### 5.4 Architektur (BIM-light, aber frei)
- Geschosse und Ebenen, Raster/Achsen.
- **Intelligente Bauteile**: Wand (mit Schichtaufbau), Decke, Dach (Satteldach, Walmdach, Pultdach, frei), Treppe (Assistent), Fenster und Türen (setzen sich automatisch in die Wand), Stützen, Träger, Geländer.
- Räume mit automatischer Flächen- und Volumenberechnung (Wohnflächenberechnung).
- Automatisch abgeleitete Grundrisse, Schnitte und Ansichten, die sich bei Änderungen aktualisieren.
- Jede Form kann ein Bauteil werden: Freiform-Fassaden aus der Freiform-Modellierung sind ausdrücklich erlaubt.
- Gelände aus Höhenlinien, Sonnenstand nach Ort und Datum.

### 5.5 Technische Zeichnungen
- Ableitung aus 3D: Ansichten, Schnitte, Details, Bemaßungen, Toleranzen, Stücklisten, Schriftfeld nach DIN/ISO-Vorlagen.
- Export als PDF, DXF, DWG.

### 5.6 Rendering und Visualisierung
- **Live-Viewport in drei Stufen**: Skizze/Technisch → Echtzeit-PBR (Schatten, Ambient Occlusion, Reflexionen) → **progressiver Pathtracer** für fotorealistische Bilder, ohne Export.
- Material-Bibliothek (Holz, Beton, Glas, Metall, Stoffe, Pflanzen) mit Drag-and-drop auf Flächen, physikalisch korrekte PBR-Materialien.
- HDRI-Himmel, physikalische Sonne, Kunstlicht (IES), Kamera mit Brennweite, Belichtung, Tiefenschärfe.
- Szenen und Kamerafahrten, Video- und 360°-Panorama-Export, VR-Ansicht (WebXR).
- Entourage: Bäume, Menschen, Möbel, Autos als Bibliothek.

### 5.7 Import / Export
STEP, IGES, STL, OBJ, 3MF, glTF/GLB, FBX, DXF, DWG, IFC, USD/USDZ, SKP (Import), PDF, PNG/JPG/EXR. Eigenes offenes Dateiformat (JSON + Binärdaten, versionierbar).

### 5.8 Kollaboration und KI (spätere Phase)
- Echtzeit-Zusammenarbeit (CRDT), Kommentare direkt im Modell, Teilen per Link.
- KI-Assistent: „Mach das Fenster 20 cm breiter", „Erzeuge ein Satteldach mit 35°", Modell aus Handskizze oder Foto erzeugen, Fehler in der History erklären.

---

## 6. Benutzeroberfläche (Design-Spezifikation)

**Gesamtbild:** Das Modell ist der Star. Die UI ist ruhig, schwebend und verschwindet, wenn man sie nicht braucht.

- **Viewport** füllt den ganzen Bildschirm. Unendliches, adaptives Raster, ViewCube/Gizmo oben rechts, Navigation per Maus (Orbit/Pan/Zoom frei belegbar mit Presets „wie SolidWorks", „wie AutoCAD", „wie Blender", „wie SketchUp"), Trackpad-Gesten, Touch und Stift.
- **Werkzeugleiste unten mittig** (schwebend, wie Figma/Shapr3D), maximal ca. 10 Icons, gruppiert: Auswahl · Skizze · Formen · Push/Pull · Ändern · Architektur · Bemaßen · Rendern. Gruppen klappen auf.
- **Kontext-Ring** am Cursor oder Rechtsklick: nur die relevanten Aktionen für die Auswahl.
- **Eigenschaften-Panel rechts**, erscheint nur bei Auswahl: Maße, Material, Parameter, live editierbar.
- **Links einklappbar**: Projektbrowser (Bauteile, Geschosse, Layer, Szenen) und **History-Zeitleiste**.
- **Befehlspalette** mit `Strg/Cmd + K`: jede Funktion per Suche erreichbar, inklusive Synonymen aus anderen Programmen (wer „Extrude", „Austragung" oder „Push Pull" tippt, findet dasselbe Werkzeug).
- **Inline-Hinweise**: Jedes aktive Werkzeug zeigt in einer kleinen Zeile unten, was als Nächstes zu tun ist und welche Tasten helfen.
- **Design-System**: eigene Design-Tokens (Farben, Abstände, Radien, Typografie), Hell- und Dunkelmodus, 8-px-Raster, eine klare Akzentfarbe, Icons in einem einheitlichen Stil, flüssige Mikroanimationen (unter 150 ms), WCAG-2.2-AA-Kontraste, vollständige Tastaturbedienung.
- **Mehrsprachig** ab Tag 1 (Deutsch und Englisch), metrische und imperiale Einheiten.
- **Performance-Ziele**: 60 fps bei 1 Mio. Dreiecken, Programmstart unter 3 Sekunden, jede UI-Reaktion unter 100 ms. Schwere Geometrie-Berechnungen laufen in Web Workern, die UI friert nie ein.

---

## 7. Hilfe, Tutorials und Onboarding

- **Erster Start**: 60-Sekunden-Willkommen mit Auswahl „Ich bin Architekt / Ingenieur / Designer / Einsteiger / Umsteiger von [Programm]". Danach passen sich Vorlagen, Shortcuts und Tutorials an.
- **Interaktive Tutorials im Programm selbst** (nicht nur Videos): Schritt-für-Schritt-Overlays, die auf das echte Werkzeug zeigen und erkennen, ob der Schritt geschafft ist. Startpaket:
  1. Erste Schritte: Navigation, Auswählen, Zeichnen (5 Min.)
  2. Mein erstes Haus: Grundriss, Wände, Fenster, Dach, Rendering (15 Min.)
  3. Mechanisches Bauteil mit Skizze, Constraints und Features (15 Min.)
  4. Freiform: Designer-Stuhl mit SubD (15 Min.)
  5. Technische Zeichnung ableiten (10 Min.)
  6. Fotorealistisch rendern: Licht, Material, Kamera (10 Min.)
- **Hilfe-Center** mit Suche, kurzen animierten Clips pro Werkzeug, Glossar und „Ich komme von SolidWorks/AutoCAD/SketchUp/Blender"-Umsteigerleitfäden.
- **Kontexthilfe**: `?` oder langes Hovern über einem Werkzeug zeigt eine Mini-Animation und den Shortcut.
- **Beispielprojekte**: Einfamilienhaus, Möbel, Getriebe, Produktdesign.

---

## 8. Technische Architektur (Vorschlag, begründet abweichen erlaubt)

- **Frontend**: TypeScript, React (oder SolidJS) für die UI, Zustand mit Zustand/Redux-ähnlichem Store plus Command-Pattern für Undo/Redo.
- **Rendering**: Three.js mit **WebGPU** (Fallback WebGL2), progressiver Pathtracer (z. B. `three-gpu-pathtracer` oder eigener WebGPU-Pathtracer), PBR-Materialien, Post-Processing (SSAO, Bloom, Tonemapping).
- **Geometrie-Kern** (das Herzstück):
  - B-Rep, NURBS, Booleans, Fillets, STEP/IGES: **OpenCascade** via WebAssembly (`opencascade.js` / `replicad` als Ausgangspunkt).
  - Schnelle Mesh-Booleans: **Manifold** (WASM).
  - Skizzen-Constraint-Solver: **PlaneGCS** (aus FreeCAD, nach WASM kompiliert) oder ein eigener Solver.
  - SubD: eigene Implementierung (Catmull-Clark) mit Umwandlung in NURBS/B-Rep.
  - Alles in **Web Workern**, Kommunikation über eine klar typisierte API.
- **Architektur/BIM**: eigenes Bauteil-Modell, IFC-Import/Export über `web-ifc`.
- **Datenformat**: eigenes, dokumentiertes Format; Persistenz lokal (IndexedDB/OPFS) und optional Cloud.
- **Kollaboration (später)**: Yjs (CRDT).
- **Desktop**: Tauri.
- **Tests**: Vitest (Unit), Playwright (E2E und visuelle Regressionstests der UI und des Viewports), Geometrie-Testfälle mit Referenzmodellen.
- **Qualität**: strikte TypeScript-Typen, ESLint, Prettier, CI, Performance-Budgets in der CI.

Lizenzen aller Bibliotheken prüfen (OpenCascade ist LGPL) und in `docs/lizenzen.md` dokumentieren.

---

## 9. Vorgehen in Phasen

Baue nicht alles auf einmal. Liefere in jeder Phase etwas Lauffähiges, das man ausprobieren kann.

| Phase | Inhalt | Ergebnis |
|---|---|---|
| **0. Analyse & Design** | Wettbewerbsanalyse, Personas, Design-System, klickbarer UI-Prototyp, Architektur-Dokument | `docs/` + UI-Prototyp |
| **1. Fundament** | App-Gerüst, Viewport, Navigation, Raster, Auswahl, Undo/Redo, Speichern/Laden, Befehlspalette | Leeres, aber wunderschönes Programm |
| **2. 2D + Skizze** | Zeichenwerkzeuge, Einrasten, Constraints, Bemaßung, Layer, DXF | Präzises 2D-Zeichnen |
| **3. 3D-Volumen** | Push/Pull, Features, History-Zeitleiste, Booleans, Fillets, Variablen, STEP/STL | Parametrische Bauteile |
| **4. Architektur** | Geschosse, Wände, Türen, Fenster, Dächer, Treppen, Pläne, IFC | Ein Haus in 15 Min. |
| **5. Rendering** | Materialien, Licht, Echtzeit-PBR, Pathtracer, Bild-/Video-Export | Fotorealistische Bilder |
| **6. Freiform** | NURBS-Flächen, SubD, Analysewerkzeuge | Designer-Formen |
| **7. Zeichnungen & Baugruppen** | Zeichnungsableitung, Baugruppen, Stücklisten | SolidWorks-Niveau |
| **8. Hilfe & Onboarding** | Interaktive Tutorials, Hilfe-Center, Beispielprojekte (laufend ab Phase 1 mitbauen) | Lernkurve fast null |
| **9. Kollaboration & KI** | Echtzeit-Teamarbeit, KI-Assistent | Zukunftssicher |

**Definition of Done pro Phase:** Alle Tests grün, Performance-Ziele erfüllt, jede neue Funktion hat ein Hilfe-Kapitel, ein kurzer Usability-Durchlauf (siehe Agent `ux-tester`) wurde gemacht und die gefundenen Probleme sind behoben.

---

## 10. Agenten-Team

Arbeite als **Orchestrator** und delegiere an die spezialisierten Sub-Agenten aus `.claude/agents/`. Jeder Agent liefert Ergebnisse zurück, du integrierst, prüfst und entscheidest.

| Agent | Aufgabe |
|---|---|
| `cad-domain-expert` | Wettbewerbsanalyse, Funktions-Spezifikationen, prüft fachliche Korrektheit (CAD, BIM, DIN/ISO) |
| `ux-ui-designer` | Design-System, Layouts, Interaktionsmuster, Mikroanimationen, Barrierefreiheit |
| `geometry-kernel-engineer` | OpenCascade/Manifold/Constraint-Solver, Geometrie-API, Worker, Robustheit |
| `graphics-rendering-engineer` | Viewport, WebGPU, Shader, Pathtracer, Materialien, Performance |
| `frontend-architect` | App-Struktur, State, Undo/Redo, Dateiformat, Build, Code-Qualität |
| `architecture-bim-specialist` | Wände, Dächer, Treppen, Geschosse, Pläne, IFC |
| `tutorial-docs-writer` | Hilfe-Center, interaktive Tutorials, Umsteigerleitfäden (Deutsch + Englisch) |
| `qa-test-engineer` | Unit-, E2E-, visuelle und Geometrie-Tests, Performance-Budgets |
| `ux-tester` | Testet jedes Feature aus Sicht eines Anfängers und eines Profis, meldet Reibung |

---

## 11. Arbeitsregeln

1. **Erst denken, dann bauen**: Zu Beginn jeder Phase einen kurzen Plan schreiben (Ziel, Dateien, Risiken), dann umsetzen.
2. **Nutzer zuerst**: Bei jeder Entscheidung fragen „Würde ein Architekt ohne CAD-Erfahrung das ohne Hilfe verstehen? Würde ein SolidWorks-Profi es schneller finden als in SolidWorks?" Beides muss „Ja" sein.
3. **Keine Platzhalter**: Was gebaut ist, funktioniert wirklich. Unfertiges wird klar als „in Arbeit" markiert und nicht in der UI angezeigt.
4. **Robustheit vor Feature-Menge**: Ein Fillet, das immer klappt, ist mehr wert als zehn Werkzeuge, die manchmal abstürzen.
5. **Fehlermeldungen sind Hilfe**: Jede Meldung sagt, was passiert ist, warum, und bietet eine Lösung per Klick an.
6. **Selbstkritik**: Nach jedem Feature mit `ux-tester` und `qa-test-engineer` prüfen, Screenshots ansehen, verbessern.
7. **Dokumentieren**: `docs/` aktuell halten (Architektur, Entscheidungen, Lizenzen, Roadmap).
8. **Kleine, saubere Commits** mit klaren Nachrichten.

---

## 12. Erster Auftrag

Starte jetzt mit **Phase 0 und Phase 1**:

1. Erstelle `docs/wettbewerbsanalyse.md` (mit `cad-domain-expert`).
2. Erstelle `docs/design-system.md` und die Design-Tokens (mit `ux-ui-designer`).
3. Erstelle `docs/architektur.md` mit Begründung der Technologiewahl (mit `frontend-architect` und `geometry-kernel-engineer`).
4. Baue das App-Gerüst mit Viewport, Navigation, Raster, Auswahl, Undo/Redo, Befehlspalette, Werkzeugleiste, Eigenschaften-Panel, Hell/Dunkel-Modus und Speichern/Laden.
5. Baue als Beweis das erste Werkzeug komplett: **Rechteck zeichnen → Push/Pull → Maß tippen → in der History ändern**, mit Einrasten, Hinweiszeile und einem Mini-Tutorial.
6. Teste alles (`qa-test-engineer`, `ux-tester`), zeige Screenshots und schlage die nächsten Schritte vor.

Zeig mir am Ende jeder Phase, was funktioniert, wie man es startet und was als Nächstes kommt.
