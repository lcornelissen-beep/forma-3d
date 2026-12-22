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
| 2e | Bedingungen in Linienzügen ✅ (waagerecht, senkrecht, Länge, parallel, rechtwinklig, gleich lang, fixiert; Solver mit Freiheitsgrad-Anzeige, treibende Maße); Trimmen ✅ (X); Zeichnen auf Seitenflächen ✅ (Tasche hinein, Körper heraus) | ✅ |
| 3a | CAD-Kern OpenCascade (replicad) im Web-Worker: Aussparungen/Bohrungen von der Deckfläche, Kanten verrunden/fasen, STEP- und STL-Export | ✅ |
| 3b | Körper vereinen/abziehen/Schnittmenge (nachträglich umschaltbar), Variablen und Formeln in jedem Maßfeld (live verknüpft) | ✅ |
| 3c | Aushöhlen (Wandstärke), Spiegeln, Reihe, Kreismuster – als Schritte mit änderbarer Art, Anzahl und Abständen | ✅ |
| 3d | Einzelne Kanten anklicken und verrunden/fasen (auch Kanten von Bohrungen und Booleans) | ✅ |
| 4a | Wand-Werkzeug (W) mit Stärke, Höhe, Lage zur Achse, geschlossene Räume; Türen (D) und Fenster (N) als Öffnungen per Klick | ✅ |
| 4b | Geschosse (Höhe, aktives Geschoss, nur aktives zeigen, Höhenänderung verschiebt darüberliegende), Bodenplatte und Decke für Räume | ✅ |
| 4c | Dach auf Raum (Sattel-, Pult-, Flachdach mit Neigung, Überstand, Giebelwänden), gerade Treppe (T) mit Schrittmaß-Prüfung, Grundriss je Geschoss als SVG 1:100 mit Türaufschlag, Fenstern, Treppe, Raumfläche, Gesamtmaßen | ✅ |
| 4d | Live-Schnittebene (waagerecht/senkrecht, dunkle Schnittflächen), IFC4-Export (Wände, Decken, Dächer, Treppen, Türen, Fenster, Geschosse) | ✅ |
| 4e | Treppen mit Podest (L, U) und Wendeltreppe; Ansichten + Schnitt A-A als A3-Plan (SVG, Maßstab automatisch); Dächer für L-, T- und U-Grundrisse (Kehlen); IFC-Import (Wände, Öffnungen, Decken, Dächer werden bearbeitbare Bauteile) | ✅ |
| 5a | Materialbibliothek (12 Materialien mit prozeduralen Texturen) für Körper, Wände, Platten; Fenster als Glas; Sonnenstand nach Uhrzeit mit Schatten; PNG-Export in 2-facher Auflösung | ✅ |
| 5b | Fotorealistische Ansicht: progressiver GPU-Pathtracer mit Himmel, Sonne, Glas, Spiegelungen; Bild speichern | ✅ |
| 5c | Kamerafahrten als Video; Umgebungen (Himmel, Studio, Abendrot, Bewölkt) und eigene .hdr/.exr-Panoramen; Entrauschen (kantenerhaltend) | ✅ |
| 6a | Drehkörper (Skizze um ihre linke Kante drehen, Winkel 1–360°) und Ausformen/Loft zwischen zwei Skizzen in verschiedenen Höhen, beides im CAD-Kern mit Aushöhlen/Muster kombinierbar | ✅ |
| 6b | Spline-Werkzeug (S) und „Glatte Kurve“ für jeden Linienzug; Sweep: geschlossenes Profil entlang eines Pfads (Rohre, Handläufe) | ✅ |
| 6c | Unterteilungsflächen (SubD) mit direkt ziehbaren Käfig-Punkten, Zebra-Analyse, SubD-Körper im STEP als geschlossenes Flächennetz | ✅ |
| 7 | Zeichnungen (A3, drei Ansichten, Isometrie, Gesamtmaße, Schnitt A-A mit Schraffur, Mittellinien); Baugruppen (Bauteile, Stückliste, Explosionsansicht, verschieben/drehen, Fläche an Fläche anlegen) | ✅ |
| 8 | Hilfe-Center mit Suche (umlaut-tolerant), Kategorien, „Ausprobieren“-Knöpfen; 5 interaktive Tutorials (Erste Schritte, Erstes Haus, Bauteil mit Bohrung, Erstes Bauteil mit Skizze auf Fläche, Organische Form), die das Modell prüfen | ✅ (weitere Tutorials laufend) |
| 9 | KI-Assistent (Claude, eigener API-Schlüssel, ändert Bauteile über Werkzeuge, jede Änderung ein Undo-Schritt); Teilen per Link (Modell komprimiert im Link, ohne Server) | ✅ (Echtzeit-Zusammenarbeit braucht einen Server, offen) |
| UI | Oberfläche nach `docs/UI-VERBESSERUNG-PROMPT.md`: Audit (`docs/ux-audit.md`), Konzept, Glossar; Topbar über volle Breite, Achsenkreuz, einklappbare Abschnitte, Startkarte mit „Zuletzt“, Panels ausblenden, Aktionsleiste an der Auswahl, Verlaufsliste, Zahlenfelder mit Pfeiltasten/Ziehen, Fragen in der Palette, Kontrast/Zielgrößen nach WCAG 2.2 AA, mitgelieferte Schriften, 20 visuelle Regressionstests | ✅ |
| 10 | Fundament für Konstrukteure: STEP/STL-Import, Feature-Baum (Rückrollleiste, Unterdrücken, Umsortieren), Messen und Masseeigenschaften, Langloch/Vieleck/Mittelpunkt-Rechteck/Hilfslinien, Beziehungen (Winkel, Radius, tangential, konzentrisch, symmetrisch, Mittelpunkt, auf Linie, deckungsgleich), Durchmesser, Referenzebenen (Abstand, Winkel), Skizzen auf schrägen Flächen | ✅ weitgehend (Restliste 17.12.: Ellipse, Skizze spiegeln, Elemente übernehmen fertig; offen: Beziehungen zwischen verschiedenen Skizzen, stabile Bezüge; IGES fehlt im OCC-Build; Referenzebenen sind Werkzeug-Einstellungen, keine eigenen Baum-Einträge) |
| 11 | Teile-Funktionen: Austragen-Optionen (Mittelebene, Formschräge, dünnwandig, bis Tiefe), Kuppel, Rippe, Muster an Punkten einer Linie und gleichmäßig entlang einer Kurve, Körper teilen (Ebene quer zu X/Y/Z, ein Teil oder beide mit Abstand, auch direkt an einer gewählten Fläche), Drehkörper um jede Skizzenkante mit Achsabstand (Ringe), veränderliche Verrundung, Ein-Klick-Lösungen für fehlerhafte Schritte, Sweep mit Verdrehung und Verjüngung, ebene Flächen direkt verschieben (auch an importierten Teilen), Austragen bis Körper | 🔨 läuft (11a–h fertig; offen: Gewinde als Geometrie, Fläche löschen, Loft mit Führungskurven) |
| 12 | Baugruppen: Kollisionsprüfung (Überschneidungen mit Volumen, so wie die Teile stehen), Normteile (Sechskant- und Zylinderschrauben, Muttern, Scheiben M3–M20 nach ISO), dauerhafte Verknüpfungen (aufeinanderlegen mit Abstand, mittig ausrichten, Fläche an Fläche auch an schrägen Flächen wie Dachflächen oder Seiten gedrehter Teile, Winkel zwischen zwei Flächen), Bauteil-Kopien (Instanzen, eigene Lage, gleiche Form), Bauteile und Kopien mit der Maus ziehen | ✅ fertig (offen: Zahnrad/Nocken-Verknüpfungen, Baugruppen in eigenen Dateien) |
| 13 | Zeichnungen: Bohrungs-Hinweise mit Gewinde/Senkung/Passung (ISO 286) und steigende Lagemaße, Schriftfeld (Nummer, Werkstoff, Gezeichnet/Geprüft), Allgemeintoleranz ISO 2768, Oberflächenangabe Ra, Änderungstabelle, Blatt als DXF (Ebenen je Linienart), Positionsnummern zur Stückliste, Einzelheit für kleine Bohrungen | ✅ fertig (Restliste 17.12.: Einzelmaße frei setzen, Form- und Lagetoleranzen nach ISO 1101, mehrere Blätter fertig) |
| 14 | Blech und Schweißen: Blechteil aus offener Linie (Dicke, Biegeradius, K-Faktor nach DIN 6935 oder eigener, Materialseite), Abwicklung als DXF mit Biegelinien; Schweißkonstruktion: 37 Profile nach EN (Quadrat-/Rechteck-/Rundrohr, Winkel, Flachstahl, IPE, UPE) entlang jeder Linie (auch auf senkrechten Ebenen), Gehrung oder Stumpfstoß, Kehlnähte a3/a4/a5 als Geometrie mit Nahtlänge, Profil drehen, Zuschnittsliste mit Längen, Sägewinkeln und Gewicht (CSV) | ✅ fertig (Restliste 17.12.: Laschen an Blechkanten, Abwicklung mit Bohrungen/Ausschnitten/Kerben fertig; 17.12.: Kehlnähte als Geometrie; offen: Endkappen, Laschen an Biegungen entlang) |
| 15 | Festigkeit (FEM): Körper wählen, Flächen als Lager festhalten, Kräfte auf Flächen (nach unten/oben, ±X/±Z, senkrecht), Werkstoff aus der Bibliothek, Netz grob/mittel/fein; Ergebnis als Farben (von Mises) auf dem Körper, Verformung übertrieben, größte Spannung/Verschiebung, Sicherheitsfaktor mit Urteil; Eigenfrequenzen (erste drei, Eigenform schwingt im Bild); Rechnung im Hintergrund mit Fortschritt und Abbrechen | ✅ fertig (offen: Kontakt zwischen Teilen, Druck/Temperatur, Rechnen auf der GPU, Netz an Kerben verfeinern) |
| 16 | Formenbau und Fertigung: Formschrägen-Analyse (Entformrichtung, Mindestwinkel, grün/gelb/rot) und Krümmung als Farben; Form erstellen (Block minus Teil mit Schwindmaß, Kern und Kavität an der Trennebene, Innenkerne der richtigen Hälfte); Druckvorbereitung (passt auf den Drucker, geschlossen, Volumen, Filament, Überhänge) und 3MF-Export; 2,5D-Fräsen (Tasche, Außen-/Innenkontur, Durchgänge, Haltestege, Bohren mit G81/G83 oder einfachen Bewegungen, G-Code); gekrümmte Fläche zwischen zwei offenen Linien, verdickt | ✅ fertig (offen: gestufte Trennflächen, Füllfläche aus 3D-Rändern, Trimmen von Flächen, Slicen selbst) |
| 18 | Bedienung wie SolidWorks und KI-Konstrukteur (Wunsch Leonard 17.12. 15:32): Fenster angedockt links neben dem Verlauf und verschiebbar, Rechtsklick dreht immer (auch über Fenstern), Drehen um den Mauspunkt mit Auslaufen, Bohrungsassistent (Klick verschiebt, OK beendet, Bohrung bleibt sichtbar), Gewinde-Darstellung (ISO 6410) und Schrauben-Vorschau; KI mit Fachwissen (Maschinenbau, ISO 128/129, DIN 1356, Zimmerei, Dachdeckerei), Konstrukteur-Modus (baut Schritt für Schritt, Bauteile mit Namensschildern, startet die Festigkeitsprüfung selbst, Sprache rein/raus); Pläne lesen: Grundriss-Rahmen auf Blättern mit mehreren Ansichten, Schnitt-Rahmen, KI liest Bilder, Texte mit Lage und Wandlinien und baut | ✅ fertig (offen: Bewegungs-/Biegesimulation, mehrere Grundrisse eines Blatts in einem Durchgang) |
| 19 | KI über das eigene Claude-Konto (Wunsch Leonard 17.12. 15:47): FORMA als private Seite in claude.ai, die KI läuft dort ohne Schlüssel über sein Konto; Sprache (Diktat), Vorlesen und Speichern über claude.ai | ✅ fertig (offen: Drucken der Zeichnung aus claude.ai) |
| 17 | Team und Größe: Versionen je Modell (speichern, vergleichen, freigeben, zurückholen); Makros mit der Skript-Schnittstelle `forma` (Worker mit Zeitlimit, ein Undo-Schritt, Beispiele); Offline-App (Manifest, Service Worker, installierbar); große Baugruppen (Kopien instanziert, gemeinsame GPU-Geometrie) | ✅ fertig (offen: Echtzeit-Zusammenarbeit braucht einen Server, Detailstufen/Vereinfachen ferner Teile, MBD/3D-Maße am Modell, Makro-Aufnahme) |

## Nächste konkrete Schritte

Ab Phase 10 folgt der Plan aus `docs/solidworks-vergleich.md` (Lückenanalyse gegen SolidWorks, Phasen 10–17):
10 Fundament für Konstrukteure (Bezugsgeometrie, Skizzen überall, Beziehungen, Baum, STEP-Import) → 11 Teile-Features →
12 Baugruppen → 13 Zeichnungen → 14 Blech/Schweißen → 15 FEM → 16 Flächen/Formenbau/Fertigung → 17 Team und Größe.
Die Punkte unten gehen in diesen Phasen auf.


1. Echtzeit-Zusammenarbeit (mehrere Personen gleichzeitig): braucht einen Sync-Server (z. B. Yjs/WebSocket); Teilen per Link gibt es schon
2. Baugruppen: Zahnrad/Nocken (Winkel-Verknüpfung fertig 17.12.)
4. Weitere Tutorials (Assistent, Teilen, Baugruppe; „Skizze auf Fläche“ fertig 17.12.), Leonards Rückmeldungen aus dem Test einarbeiten
5. Oberfläche, noch offen aus dem UI-Prompt: Mini-Animationen in Tooltips (Ansichtswürfel mit Seiten/Kanten/Ecken, eigene Tooltips, „Wusstest du?“-Tipps und umbelegbare Tastenkürzel sind fertig)
6. GitHub-CI: die E2E-Tests laufen auf den langsamen GitHub-Rechnern (Software-WebGL) teilweise in Zeitüberschreitungen; seit 16.12. mit längeren Zeiten, einem Worker und einer Wiederholung. Lokal sind alle Tests grün.

## Technik Phase 10 (Fundament für Konstrukteure)

- STEP/STL-Import: `ImportFeature` (Daten im Dokument, SHA-256), OCC liest STEP mit Faktor 0,001, STL über eigenes `parseStl` + `meshSolid` (replicad `importSTL` wirft in WASM). Worker-Anfrage `inspect` liefert Hülle und Volumen.
- Feature-Baum: `FormaDocument.suppressed`/`rollback`, `activeFeatures()` für den Rebuild, `normalizeHistory()` in `commit()` setzt neue Schritte an die Rückrollleiste.
- Messen: `core/measure.ts`; Trägheit aus `MomentOfInertia` um 6 Achsen durch den Schwerpunkt (gp_Mat ist im Build nicht gebunden).
- Skizzenformen: `polygonPoints`, `slotChain` (draft.ts) erzeugen geschlossene Linienzüge; `construction` an Linienzügen (gestrichelt, nie füllbar, nicht im DXF).
- Beziehungen: `constraints.ts` rechnet mit Bulges (Bogen-Tangente = Sehne ± 2·atan(b), Mittelpunkt, Radius); `constraintValid()` prüft vor dem Einfügen; Werte (Länge, Radius, Winkel) über `setConstraintValue()`.
- Schräge Ebenen: `SketchFace.tilt`/`base`, `faceAxes()` liefert u, v, n in Weltkoordinaten; `SideProfile` trägt `tilt`/`base` bis in OCC (`sweptSide`) und die Mesh-Vorschau. Referenzebenen: `workPlaneFace(plane, offset, angle)`.
- Tests: `refplanes.test.ts`, `relations.test.ts`, `sketchShapes.test.ts`, `tree.test.ts`, `measure.test.ts`, OCC-Test für 45°-Ebene; E2E `cad-import`, `feature-tree`, `measure`, `sketch-shapes`, `relations`, `ref-planes`.

## Technik Oberfläche (UI-Prompt)

- Topbar `App.tsx` in drei Gruppen (`.tb-group`), Standardansichten als `.segmented`; Rechenstatus `.kernel-pending` als Pille unter der Leiste.
- Achsenkreuz: Canvas `.gizmo` im Viewport, wird nur neu gezeichnet, wenn sich die Kamera dreht; Klick auf ein Achsenende → `setView` (auch `back`/`left`).
- `PanelSection` in `Panels.tsx`: einklappbar, Zähler, Aktionen, Zustand in `localStorage` (`forma.section.<id>`); ein neuer Eintrag öffnet den Abschnitt.
- Aktionsleiste: der Viewport veröffentlicht das Bildschirm-Rechteck der Auswahl (`selectionRect`), `selectionActions()` wählt die Befehle je Auswahl (auch für das Rechtsklick-Menü).
- Einpassen nach Laden: `fitRequest` im Store, der Viewport passt bis zu 4 s nach dem Laden erneut ein, wenn der CAD-Kern Körper nachliefert; jede Mausaktion beendet das.
- Verlauf: `describeChange()` (`core/undoNames.ts`) benennt jeden Schritt aus dem Unterschied zweier Dokumente.
- Zuletzt geöffnet: `io/recent.ts` (max. 5 Modelle bis 400 kB im Browser).
- Erstes 3D-Bild eine Aufgabe später, damit die Oberfläche vor dem Übersetzen der Shader erscheint.
- Prüfungen: `e2e/ux-audit.spec.ts` (streng), `e2e/visual.spec.ts` (Snapshots aktualisieren mit `--update-snapshots`).

## Technik Phase 9 (KI-Assistent, Teilen)

- `src/ai/assistant.ts`: `TOOLS` (update_feature, add_features, delete_features, set_variable, run_command mit Freigabeliste), `applyTool()` rein auf dem Dokument (prüft mit `validFeature`, meldet neue Rebuild-Fehler zurück), `runTurn()` als eigene Werkzeug-Schleife mit `claude-opus-5-5`, `effort: medium`, Server-Fallback `fallbacks: 'default'`. Der Systemtext enthält `src/core/model.ts` per `?raw`, damit das Format immer stimmt; der aktuelle Zustand (Modell-JSON, Auswahl, Einheit, Fehler) geht mit jeder Nachricht mit.
- Schlüssel nur in `localStorage` (`forma.anthropicKey`), das SDK wird erst beim ersten Senden geladen. Panel: `src/ui/AssistantPanel.tsx`, Strg+J.
- `src/io/share.ts`: Modell-JSON → deflate-raw → base64url in `#m=…`; beim Laden und bei `hashchange` wird es geöffnet (Commit, also mit Strg+Z rückgängig) und die Adresse bereinigt.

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

## Technik Phase 4a

- `WallFeature` (Achse als Linienzug, Stärke, Höhe, `justify`) → `wallGeometry()` in `src/core/walls.ts` bildet die Kontur per Versatz (offene Wände: rechte Seite + umgekehrte linke Seite; geschlossene: Außen- und Innenring, der Innenring wird exakt ausgeschnitten).
- `OpeningFeature` (Tür/Fenster: Segment, Abstand, Breite, Höhe, Brüstung) wird als exakter Schnitt (`CutShape.exact`) durch die Wand gerechnet.
- Wand-Werkzeug = Linien-Werkzeug im Wand-Modus (`wallMode`), gleiche Eingabe (Klicks, getippte Längen, Bögen mit Tab).

## Technik Phase 4b

- `doc.storeys` (Name, Höhe); Höhen über `storeysOf()` abgeleitet. Aktives Geschoss und „nur aktives zeigen“ sind App-Zustand.
- Zeichenebene ohne Treffer = Höhe des aktiven Geschosses; Wände starten immer auf dem Geschossboden.
- `SlabFeature` (Boden/Decke) nimmt die Außenkontur eines geschlossenen Raums; Standard: Geschoss 2,75 m, Wand 2,55 m, Decke 0,20 m.

## Technik Phase 5a

- `src/core/materials.ts`: Bibliothek mit Farbe, Rauheit, Metall, Deckkraft und Muster je Material; `sunDirection(hour)` rechnet den Sonnenstand (Ost = +X, Süd = +Z).
- `src/viewport/materials.ts` erzeugt Texturen prozedural im Canvas (keine Bilddateien, keine Lizenzfragen) und projiziert UVs per Box-Mapping in Metern, damit Ziegel und Fliesen maßstäblich sind.
- `material` hängt an Push/Pull, Wand und Platte und wandert über `rebuild()` an den Körper. Fenster-Aussparungen bekommen eine Glasscheibe.
- Bild-Export rendert die aktuelle Ansicht mit doppelter Pixeldichte, ohne Griffe und Hilfslinien.

## Technik Phase 4c

- `src/core/arch.ts`: Dächer und Treppen sind ein Profil in einer senkrechten Ebene (`SideProfile`: Ursprung, Richtung u, Punkte als (u, Höhe), Länge), das waagerecht entlang w = (−u.y, u.x) gezogen wird. Viewport (ExtrudeGeometry mit Basis-Matrix) und CAD-Kern (`sweptSide` mit `Plane`) nutzen dieselbe Beschreibung; ein Kern-Test prüft, dass beide an derselben Stelle liegen.
- Dächer nehmen das umschließende Rechteck des Raums plus Überstand. Die Traufe liegt um Überstand × tan(Neigung) tiefer, damit die Dachunterseite genau auf der Wandaußenkante aufliegt. Giebeldreiecke (und beim Pultdach die hohe Seite) schließen als eigene Körper `roof:fillN` mit dem Wandmaterial.
- Treppen: Steigungen aus Geschosshöhe (Ziel 17,5 cm), Auftritt aus Schrittmaßregel 2s + a = 63 cm; die Eigenschaften zeigen, ob das Schrittmaß bequem ist (59–65 cm, Steigung ≤ 20 cm).
- `src/io/plan.ts`: Grundriss als SVG, Schnitt 1 m über Geschossboden, 1 m = 10 mm (druckt in 1:100), Türen schlagen in den Raum auf.

## Technik Phase 5b

- `src/viewport/photo.ts`: `three-gpu-pathtracer` 0.0.28 (letzte Version mit `WebGLPathTracer`; ab 0.0.29 nur noch WebGPU). Fest gepinnt in package.json.
- Die Fotoszene ist eine Kopie der Körper (ohne Kanten, Raster, Griffe, Vorschau-Geister), dazu Boden, Sonne aus dem Sonnenstand und ein Verlaufshimmel als Umgebungslicht. Fensterscheiben werden echtes Glas (Transmission).
- Jedes Bild fügt einen Durchgang hinzu; Kamerabewegung startet neu. Der Canvas trägt `data-photo-samples` für Tests. Im Fotomodus sind Werkzeuge und Panels ausgeblendet, Esc kehrt zurück.

## Technik Phase 6a

- `src/core/freeform.ts`: `revolveShape()` stellt die Skizze auf (x − minX = Radius, maxY − y = Höhe, Bögen wechseln dabei die Richtung), `sketchChain()` macht aus einem Kreis zwei Halbbögen.
- `RevolveFeature`/`LoftFeature` verbrauchen ihre Skizzen wie Push/Pull. Die Körper laufen immer über den Kern (`needsKernel`), die Vorschau bis dahin ist eine `LatheGeometry` bzw. ein einfaches Prisma.
- Kern: `revolved()` zeichnet auf einer senkrechten Ebene durch die Achse und dreht um die Welt-Hochachse; `lofted()` nutzt `loftWith`. Kern-Tests prüfen Zylinder, Halbdrehung, Kugel aus einem Bogen, Quader- und Quadrat-zu-Kreis-Loft über das Volumen.
- Viewport hat jetzt ein schwaches Studio-Umgebungslicht (`RoomEnvironment`), damit Metalle nicht schwarz wirken.

## Technik Phase 6b

- Splines sind Linienzüge mit `smooth: true`. `chainOf()` tastet eine zentripetale Catmull-Rom-Kurve ab (12 Punkte je Abschnitt), dadurch funktionieren Push/Pull, Drehkörper, Ausformen, Versetzen und DXF-Export ohne Sonderfälle.
- Als Sweep-Pfad interpoliert der Kern die Kontrollpunkte exakt (`drawPointsInterpolation`), Ecken in Linienzügen werden rund übergeblendet (`transitionMode: 'round'`).
- `SweepFeature {target: Profil, path: Pfad}`: das Profil wird auf seine Mitte zentriert und senkrecht an den Pfadanfang gestellt. Vorschau bis der Kern fertig ist: `TubeGeometry`.

## Technik Phase 3d

- `FilletFeature.edges = 'picked'` mit `points`: Weltpunkte auf den gewählten Kanten. Der Kern sucht die Kanten mit `withinDistance(0.01, Punkt)` und verrundet sie nach Aussparungen und Booleans, damit auch deren Kanten wählbar sind.
- Viewport: im Kantenmodus (`edgePick`) trifft der Strahl die Kantenlinien des Körpers (Kern-Kanten oder EdgesGeometry), die Kante leuchtet gelb, Klick ohne Ziehen schaltet sie um; Ziehen dreht weiterhin die Ansicht.
- `window.__forma.project(x, y, z)` liefert Bildschirmkoordinaten für E2E-Tests.

## Technik Phase 4d

- `src/io/ifc.ts`: IFC4 ReferenceView, von Hand geschriebenes STEP-Format. Jeder Körper geht mit seinem exakten Kern-Netz als `IfcTriangulatedFaceSet` hinaus und wird nach Herkunft klassifiziert (Wand, Giebel → IfcWall, Platte → IfcSlab, Dach, Treppe, sonst IfcBuildingElementProxy). Türen/Fenster als Quader mit Gesamtmaßen. Geschosse mit Höhe, Elemente per `IfcRelContainedInSpatialStructure`.
- Test liest die Datei mit `web-ifc` (nur Dev-Abhängigkeit, MPL-2.0) zurück und zählt Elementtypen und Geometrien.
- Schnitt: `renderer.clippingPlanes` mit einer Ebene; jede Körperfläche bekommt eine Rückseiten-Kopie in Dunkel, die als Schnittfläche sichtbar wird.

## Technik Phase 5c

- `FormaDocument.views` speichert Kamera-Stationen (`SavedView`: Name, Position, Ziel); Anlegen, Umbenennen und Löschen laufen über `commit()` und sind rückgängig machbar.
- `Viewport.playTour()` legt je eine zentripetale Catmull-Rom-Kurve durch Positionen und Ziele und fährt sie mit Ein-/Ausblendung ab (`data-tour` = playing/done).
- `Viewport.recordTour()` nimmt die Fahrt mit `canvas.captureStream(30)` und `MediaRecorder` als WebM (VP9/VP8, 8 Mbit/s) auf; Griffe und Maße sind dabei ausgeblendet.
- Befehle `saveView`, `playTour`, `exportVideo`; Abschnitt „Ansichten“ in der linken Leiste. Test: `e2e/tour-video.spec.ts`.

## Technik Phase 6c

- `src/core/subd.ts`: Catmull-Clark mit scharfen Kanten (Crease-Regeln für Rand- und Knickkanten). `extrusionCage()` baut aus Umriss und Höhe den Steuerkäfig (konvexe Deckel als n-Eck, nicht konvexe per Ear-Clipping), optional mit Zusatzringen.
- `PushPullFeature.subd { levels 1–4, crease, rings }` → `SolidShape.subd`; nur für Körper ohne CAD-Kern-Modifikatoren. Der Viewport zeigt das glatte Netz (Crease-Normalen) und beim Auswählen den gestrichelten Käfig.
- Zebra-Analyse: `zebraMaterial()` (Shader, gespiegelte Streifen in Weltkoordinaten, respektiert Schnittebenen), Schalter oben rechts, Befehl `zebra`.
- Export: STL baut das Netz im Hauptthread (`src/io/stl.ts`, mm, Z oben), IFC nimmt das SubD-Netz, STEP lässt geglättete Körper mit Hinweis weg.
- Tests: `src/core/subd.test.ts`, `e2e/subd-zebra.spec.ts`.

## Technik Phase 7a

- `projectBodies()` in `src/kernel/occ.ts`: OpenCascade-HLR (`drawProjection`) im Worker liefert sichtbare und verdeckte Kanten als SVG-Pfade in mm. replicad benennt Ebenen nach ihrer Normalen, deshalb die Zuordnung Vorderansicht = 'front', Draufsicht = 'bottom', Seitenansicht von links = 'right'; Isometrie über eine `ProjectionCamera` von vorne rechts oben. Verdeckte Segmente, die auf sichtbaren Kanten liegen, werden herausgefiltert.
- `src/io/drawing.ts` `buildSheet()`: A3 quer, Rahmen nach DIN EN ISO 5457, Anordnung nach Projektionsmethode 1 (ISO 5456-2), Normmaßstab aus 10:1 … 1:1000, Gesamtmaße (ISO 129, Pfeile, Maßzahlen in mm), Schriftfeld mit Projektionssymbol.
- Dialog mit Vorschau, „Als SVG speichern“ und „Drucken / PDF“ (Druck über unsichtbares iframe, `@page A3 landscape`). Geglättete SubD-Körper werden ausgelassen und auf dem Blatt vermerkt.
- Tests: `src/io/drawing.test.ts` (Ansichtsrichtungen, verdeckte Kanten, Maßstab), `e2e/drawing.spec.ts`.

## Technik Phase 7b

- `FormaDocument.parts` (`Part { id, name, bodies, qty }`): ein Körper gehört zu höchstens einem Bauteil; `addPart()` fasst die Auswahl zusammen und nimmt die Körper aus anderen Bauteilen heraus. Verschwundene Körper (z. B. per Boolean verschmolzen) fallen über `liveParts()` heraus.
- `src/core/bom.ts`: `bomRows()` (Bauteile, danach lose Körper), Masse aus `MaterialDef.density`, `bomCsv()` (Semikolon und Dezimalkomma für deutsches Excel, BOM-Zeichen), `explodeOffsets()` (jedes Bauteil wandert vom Baugruppen-Mittelpunkt weg).
- Volumen exakt über `kernel.meshNow()` (SubD über das glatte Netz), auf 1 cm³ gerundet.
- UI: Abschnitt „Bauteile“ (Name, Menge, Explosion-Regler, Stückliste), Dialog mit Tabelle und CSV-Export, Stückliste auf der technischen Zeichnung über dem Schriftfeld.
- Tests: `src/core/bom.test.ts`, `e2e/assembly.spec.ts`.

## Technik Phase 8

- `src/ui/help.ts`: `HELP_TOPICS` (Kategorie, Titel, Text, optionaler Befehl), `searchHelp()` mit `fold()` (Groß/Klein, Umlaute, ß), `TUTORIALS` mit je einer Prüffunktion pro Schritt auf den `AppState` (z. B. „geschlossene Wand vorhanden“, „Zeichnung geöffnet“).
- Store: `tutorialId` neben `tutorialStep`; `setTutorialStep(step, id)` schließt die Hilfe beim Start.
- Hilfe-Dialog mit Reitern Themen / Tutorials / Tasten & Navigation. Neue Hilfeartikel: Eintrag in `HELP_TOPICS` plus Texte in `src/i18n.ts` (DE und EN; `help.test.ts` prüft beides).
- Kopfleiste sitzt jetzt links, damit sie sich bei 1440 px Breite nicht mit den Ansichts-Knöpfen überlappt.
- Tests: `src/ui/help.test.ts`, `e2e/help-center.spec.ts`.

## Technik Phase 2e

- `src/core/constraints.ts`: Bedingungen je Segment bzw. Segmentpaar als Residuen, Lösung per gedämpftem Gauss-Newton mit Minimum-Norm-Schritt (Punkte bewegen sich so wenig wie möglich), numerische Jacobi-Matrix, Freiheitsgrade = 2·Punkte − Rang(J). Widersprüche werden erkannt und abgelehnt (`ok: false`, Punkte bleiben).
- `PolylineFeature.constraints`; Griffe ziehen löst mit festgehaltenem Punkt, Maß im Modell ändern wird zur Längenbedingung (treibendes Maß, wie in SolidWorks).
- Store: `addConstraint()` (ersetzt gleichartige, ein Undo-Schritt), `removeConstraint()`. UI „Bedingungen“ in den Eigenschaften mit Status, Segmentwahl, Bezug, Liste und „Automatisch ausrichten“ (`autoConstraints`).
- Tests: `src/core/constraints.test.ts`, `e2e/constraints.spec.ts`.
- Trimmen (`src/core/trim.ts`, Werkzeug X): Klick auf ein gerades Stück eines Linienzugs entfernt es bis zu den nächsten Schnittpunkten mit anderen Linien auf derselben Höhe. Offene Linien werden gekürzt oder in zwei Linien geteilt, geschlossene geöffnet. Profile von Körpern und glatte Kurven werden nicht getrimmt (Hinweis). Tests: `src/core/trim.test.ts`, `e2e/trim.spec.ts`.
- Zeichnen auf Seitenflächen: `SketchFace` (senkrechte Ebene: `origin`, Richtung `u`, Höhe = Skizzen-y, Normale n = (−u.y, u.x), `host` = Körper). Rechteck, Kreis und Linie legen sich automatisch auf die senkrechte Fläche unter der Maus (auch Wände). Push/Pull nach außen ergibt einen Körper als `SideProfile`, nach innen eine Boolesche Subtraktion im Gastkörper (Werkzeug ragt 1 cm heraus). Maße, Griffe, Fangpunkte und Trimmen arbeiten in Flächenkoordinaten. Nicht unterstützt: Versetzen, Drehkörper/Ausformen/Sweep aus Flächenskizzen, DXF (keine Grundrissgeometrie). Tests: `src/core/face.test.ts`, `e2e/side-face.spec.ts`.

## Technik Phase 4e (Treppen)

- `StairFeature.shape` (`straight` | `L` | `U` | `spiral`) und `turn` (`left` | `right`). `stairParts()` in `src/core/arch.ts` liefert Läufe als `SideProfile`, Podeste und Wendelstufen als flache Blöcke, dazu Stufenlinien und Lauflinie für den Grundriss.
- L/U: Steigungen werden halbiert (mindestens 4), Podest auf halber Höhe; U mit 10 cm Treppenauge. Wendel: Säule r = 10 cm, Stufen auf der Lauflinie (2/3 der Breite) mit dem Auftritt, höchstens 40° je Stufe.
- Rebuild: ein Körper je Teil (`id`, `id:part1` …), alle mit `profileId` = Treppe; Klicken auf ein Teil wählt die ganze Treppe. Grundriss zeichnet alle Teile mit Stufen und Lauflinie.
- Tests: `src/core/stairs.test.ts`, `e2e/stairs-landing.spec.ts`.

## Direkte Eingabe, Bohrungsassistent, Bereiche (Wünsche von Leonard, 16.12.)

- Popup neben der Maus (`QuickPanel`, Store `quick`): nach einer geschlossenen Form (auch nach Versetzen) „Wie hoch?“ → `extrudeSketch()`; Aushöhlen fragt die Wandstärke; Verrunden/Fasen starten direkt mit Kanten anklicken (`edges: 'picked'`), ein Klick nahe einer Ecke wählt alle Kanten dort (`toggleFilletCorner`). Ziffern gehen ohne Klick ins Popup, Enter übernimmt.
- Bohrungsassistent (Werkzeug H, `HoleFeature`): Klick auf eine Fläche oder einen dort gezeichneten Kreis (Bohrung in dessen Mitte). Arten einfach, Senkung (90°), Flachsenkung (DIN 974), Gewinde (Kernloch, kosmetisch); Schrauben M3–M16 (`SCREWS`); durchgehend oder Sackloch. Kernel: ein gedrehter Halbschnitt je Bohrung (`holeCutter`), auf die Bohrachse gedreht.
- Bereiche „Modellieren“ und „Architektur“ (`workspace`, gespeichert): Wand, Tür, Fenster, Treppe und Geschosse nur in Architektur, Spline und Bohrung nur in Modellieren. Tastenkürzel wechseln den Bereich automatisch.
- Tests: `e2e/quick-input.spec.ts`, `e2e/hole-workspace.spec.ts`, Kernel-Test der Bohrungsvolumen in `src/kernel/occ.test.ts`.

## Bedienbarkeit nach Leonards Test (16.12. abends)

| Rückmeldung | Lösung | Commit |
|---|---|---|
| PDF → Haus hängt | Wandsuche nach Richtung/Abstand gruppiert, Schraffuren erkannt, Raster-Index statt jeder gegen jeden; Suche nach dem Öffnen mit Hinweis | b806bef |
| Drehen geht nicht | Rechte Maus ziehen dreht in jedem Werkzeug, Ziehen am Achsenkreuz, dauerhafter Hinweis unten links | 429d5f2 |
| Raster unscharf, hört auf | Raster passt sich dem Zoom an, blendet nach Bildschirmabstand aus, folgt der Kamera, weiches Ende; Zoom-out begrenzt | 429d5f2 |
| Verhältnisse/krumme Maße, Langloch zu schmal | Fangschritte 1/5 × 10ⁿ passend zum Zoom; Langloch, Verrundung, Wandstärke, Eckradius relativ zur Teilgröße | 429d5f2 |
| Ecken/Kanten eines Körpers nicht wählbar | Auswahlleiste Körper/Fläche/Kante/Ecke, Maße, Abstand zwischen zwei, Kante verrunden/fasen | 1459f58 |
| Funktionen versteckt | Knopf „Alle“ + leere Befehlssuche zeigen alle Funktionen nach Bereichen; Hilfe-Artikel | 1459f58 |

## Technik Phase 11c (Muster entlang Linie)

- `PatternFeature.kind` `points`/`curve` mit `path` (Linienzug-Id). `patternOffsets()` in `rebuild.ts`: Punkte relativ zur Körpermitte (Duplikate und Mitte entfallen), Kurve gleichmäßig nach Bogenlänge ab dem Linienanfang (geschlossen: kein Doppel am Start). Fehlercode `pattern-path`.
- OCC verschiebt Kopien um `[x, −y, 0]`. Befehle `pointPattern`/`curvePattern`, Knöpfe bei Mehrfachauswahl (Körper + freie Linie). Tests `pathPattern.test.ts`, E2E `path-pattern`.

## Technik Phase 11d (Teilen, Drehachse, veränderliche Verrundung)

- `SplitFeature` (axis x/y/z, offset, keep below/above/both, gap): OCC schneidet zuletzt (nach Mustern) mit je einer Box pro Seite (`splitShape`), bei „beide“ entsteht ein Compound aus zwei Solids; Ebene außerhalb → `split-plane`. Bei Plan-Z ist OCC −y, darum werden die Seiten getauscht.
- `addSplit()` nimmt eine gewählte ebene Fläche (Normale achsparallel) als Ebene, sonst waagerecht durch die Mitte mit Abstand ¼ Höhe.
- `RevolveFeature.axisEdge`/`axisGap`: `revolveShape()` bildet die Skizze je nach Kante auf (Radius, Höhe) ab; spiegelnde Abbildungen drehen die Bogen-Richtung um.
- `FilletFeature.radius2`: replicad `fillet([r1, r2])` je Kante.
- Tests: OCC-Tests (Volumen je Seite, Fehler, Radien, Drehachsen), E2E `split-body`.

## Technik Phase 11e (Ein-Klick-Fehlerlösungen)

- `core/fixes.ts` `fixFor(doc, id, code)`: konkrete Reparatur, wo sie sich berechnen lässt (Wandstärke unter der Grenze, halber Radius, Ebene in die Körpermitte, Anzahl 2–200, Höhe aus der Skizzengröße, Bohrungsmaße), sonst „Schritt vorerst ausblenden“ (Unterdrücken). `applyFix()` = ein Undo-Schritt. Knopf `.fix-btn` unter der Fehlermeldung im Verlauf.

## Technik Phase 11f (Sweep verdrehen/verjüngen)

- `SweepFeature.twist` (Grad) und `scale` (Endgröße, 1 = gleich), nur offene Pfade (sonst `sweep-twist`, Ein-Klick-Lösung setzt beides zurück).
- OCC `twistedSweep()`: 6–36 Querschnitte entlang des Pfad-Wires (`pointAt`/`tangentAt`, Ebene mit Normale = Richtung, lokales y = oben), jeder gedreht/skaliert, dann glatter Loft (`ruled: false`).

## Technik Phase 11g (Fläche verschieben)

- `MoveFaceFeature` (Punkt + Normale in Weltkoordinaten, Abstand): OCC sucht die Fläche mit `FaceFinder.withinDistance(1e-4).parallelTo(plane)`, extrudiert sie (`basicFaceExtrusion`) und vereint (außen) oder zieht ab (innen). Läuft nach Bohrungen und Einzelkanten, vor Mustern. Fläche weg → `face-move`.
- Punkt = Schwerpunkt des größten Dreiecks der gewählten Fläche (liegt sicher auf ihr). Fläche löschen fehlt noch (Defeaturing ist im OCC-Build nicht gebunden).

## Technik Phase 11h (Austragen bis Körper)

- `PushPullFeature.upTo` (Körper-Id, früher im Verlauf): Höhe = Abstand der Skizze bis zur Unterseite (`y0`) eines Körpers darüber bzw. Oberseite (`y1`) eines Körpers darunter, aus dem Rebuild, folgt Änderungen. Exakt für ebene waagerechte Flächen (Hüllquader). Überlappt die Skizzenhöhe den Körper → `upto-target` mit Ein-Klick-Lösung.

## Technik Phase 12a (Kollisionsprüfung)

- OCC `interferences()`: alle Körper wie platziert (`placed`), Paare mit überlappenden Hüllquadern werden geschnitten; gemeinsames Volumen > 1 mm³ zählt (Berühren nicht). Worker-Anfrage `interference`.
- Befehl `collisions`, Knopf im Bauteile-Bereich, Ergebnis `state.collisions` als Liste (Klick wählt das Paar), Funde sind ausgewählt. `formatVolume` in units.ts.

## Technik Phase 12b (Normteile)

- `core/stdparts.ts`: Maßtabellen ISO 4017/4762/4032/7089 (M3–M20), `stdFeatures()` baut normale Skizzen + Push/Pull (Schraube = Kopf ∪ Schaft, Innensechskant/Bohrung als Tasche von oben). `addStandardPart()` setzt das Teil rechts neben das Modell, legt ein Bauteil mit Normbezeichnung an (Stückliste). Dialog `StdPartsDialog` (App.tsx), Befehl `stdParts`.
- Millimeter zeigen jetzt bis zu zwei Nachkommastellen, wenn nötig (5,3 mm statt 5 mm).

## Technik Phase 12c (dauerhafte Verknüpfungen)

- `FormaDocument.mates` (`core/mates.ts`): Referenzen über das erzeugende Feature (`MateRef`: Körper, Feature = Körper/Tasche/Werkzeug/Bohrung, `end` y0/y1 für waagerechte Ebenen, sonst senkrechte Achse aus dem Umriss-Schwerpunkt). `solveMates()` läuft in jedem `commit()`, verschiebt nur `move` des bewegten Teils (stack: y, konzentrisch: x/z), zweimal für Ketten; fehlende Flächen → `broken`.
- „Fläche an Fläche“ legt bei zwei waagerechten oder zwei runden Flächen automatisch eine dauerhafte Verknüpfung an (vorher Drehen per `mateFlush`, bei Ebenen landet die erste Klickstelle auf der zweiten). Liste mit Abstand und Löschen unter „Lage von …“. Griffe/Maße werden bei verschobenen Bauteilen ausgeblendet.

## Technik Phase 12d (Bauteil-Kopien)

- `Part.copies` (je Kopie `move`/`turn` wie das Original). `placeParts()` im Rebuild hängt für jede Kopie die Körper des Bauteils noch einmal an (`<id>~<n>`, `copyOf`), mit eigener Platzierung um dieselbe Mitte. `specKey()` entfernt `~n`: alle Kopien teilen sich einen Kernel-Lauf und ein Netz.
- Auswahl/Picking zeigen auf das Original (Änderungen wirken auf alle). Stückliste: Menge × (1 + Kopien), Kopien keine eigenen Zeilen. Kollisionsprüfung, STEP/STL und Zeichnungen sehen die Kopien automatisch; Namen „Block (Kopie 1)“ über `instanceName()`.
- UI unter „Lage von …“: „Kopie hinzufügen“ (Abstand = Teilbreite + Luft entlang X), je Kopie X/Y/Z, +90° um Z, Löschen. Befehl `partCopy`.

## Technik Phase 12e (Bauteile ziehen)

- Draft `partMove` (Bauteil-Id, Kopie −1 = Original, Startlage + Versatz). Auswahl-Werkzeug: linke Maus auf einem schon gewählten Körper eines Bauteils zieht es waagerecht in der Ebene durch den Greifpunkt (Raster, Alt = frei, Maße „dx;dy“ eintippen); ohne Bewegung bleibt es ein normaler Klick. Kopien tragen `userData.instance`, damit die gegriffene Kopie wandert. Ein Undo-Schritt pro Zug.

## Technik Phase 13a (Bohrungen in Zeichnungen)

- `core/fits.ts`: ISO 286-2 Abmaße für H7/H8/H11 und h6/h7/g6/f7/k6/m6/p6 bis 500 mm. `fit` an Kreis (Tasche oder Rundkörper) und Bohrung, Auswahl in den Eigenschaften mit Abmaßen.
- `drawingAxes()` liefert je Achse einen Hinweis (`AxisNote`: Ø, Passung, Tiefe, Gewinde, Senkung). `holeAnnotations()` in `io/drawing.ts`: in jeder Ansicht, in der Bohrungen von vorn zu sehen sind, eine Hinweislinie je Bohrungsart („4× Ø8 H7 (+0,015/0)“), Platz per kleiner Suche (keine Überdeckung mit Bohrungen, anderen Texten, Blattrand), Lagemaße als steigende Bemaßung (ISO 129-1) von der linken und oberen/unteren Kante.

## Technik Phase 13b (Schriftfeld, Toleranzen, Änderungen)

- `FormaDocument.sheet` (`SheetInfo`): Zeichnungsnummer, Werkstoff, Gezeichnet/Geprüft, Allgemeintoleranz ISO 2768-1 (f/m/c/v), Oberfläche Ra (ISO-1302-Sammelangabe neben dem Schriftfeld), Änderungsliste (Index A, B …, Datum, Name). Schriftfeld nach DIN EN ISO 7200 (180 × 44 mm), Änderungstabelle über der Stückliste.
- Formular rechts im Zeichnungsdialog; Änderungen laufen über `commit()` (Undo) und legen nur das Blatt neu an (`refreshDrawing()` mit den zuletzt berechneten Ansichten, kein neuer Kernel-Lauf).
- Maßstabswahl: die Draufsicht darf bis unter die Oberkante des Schriftfelds reichen, wenn sie links davon bleibt.

## Technik Phase 13c (Zeichnung als DXF)

- `io/sheetDxf.ts`: liest das von FORMA erzeugte Blatt-SVG (Pfade M/L/H/V/A/C/Q/Z absolut und relativ, rect, circle, text; translate/scale/rotate) und schreibt DXF R12 in Papier-mm, y nach oben. Ebenen VISIBLE, HIDDEN (DASHED), CENTER, CUT, DIM, TEXT, FRAME mit Linientypen; Bögen als Polylinien, Schraffur und weißes Blatt ausgelassen. Text in ANSI_1252 mit %%c/%%d/%%p für Ø/°/±. Gilt für Werkstatt- und Architekturblatt (Knopf „Als DXF speichern“), geprüft mit ezdxf (0 Fehler).

## Technik Phase 13d (Positionsnummern)

- `projectBodies()` liefert für die Isometrie `anchors`: Mitte des Hüllquaders jedes Körpers, mit derselben Kamera wie die HLR-Projektion abgebildet (X = (1,1,0)/√2, Y = (1,−1,−2)/√6 in OCC-Koordinaten, um die Modellmitte zentriert). `itemBalloons()` zeichnet je Stücklistenzeile einen Kreis mit Nummer (ISO 6433) in einer Spalte links oder rechts der Isometrie, nach Höhe sortiert, mindestens 8 mm Abstand, Hinweislinie mit Punkt auf das Teil. Gilt auch für das DXF.

## Technik Phase 13e (Einzelheit)

- `detailView()`: ist die kleinste von vorn gesehene Bohrung der Draufsicht im Blattmaßstab kleiner als 4 mm, bekommt sie einen dünnen Kreis mit „Z“, und der Bereich (2,4 × Radius) erscheint vergrößert unter der Draufsicht (Normmaßstab bis 20:1, höchstens 90 mm), per `clipPath` auf den Kreis beschnitten, mit Mittellinien und Durchmesser.
- DXF: Gruppen mit `data-clip` werden beim Export auf den Kreis geschnitten (`clipToCircle`), nichts ragt aus dem Blatt.
- Hinweislinien weichen jetzt auch den steigenden Bemaßungen derselben Ansicht aus.

## Technik Phase 14a/b (Blechteil, Abwicklung)

- Ein Blechteil ist ein Push/Pull mit `sheet` (Dicke, Innenradius, optional K-Faktor und Materialseite) auf einem offenen, geraden Linienzug. Die Linie ist eine Außenseite des Blechs (wie die Bezugslinie einer Wand); `sheetSection()` versetzt sie um die halbe Dicke zur Mittellinie, rundet jede Ecke mit r + t/2 und legt beide Seiten (±t/2) zu einer geschlossenen Kontur mit echten Bögen zusammen. Der CAD-Kern bekommt sie als exaktes Profil.
- Abwicklung: gerade Stücke der Mittellinie + Biegezonen mit Länge φ·(r + k·t). k nach DIN 6935: k = (0,65 + 0,5·lg(r/s))/2 für r/s < 5, sonst 0,5. Ist eine Linie für die Biegezonen zu kurz, meldet der Schritt den Fehler `sheet-geometry`.
- `flatPatternSvg()` zeichnet den Zuschnitt 1:1 (mm) mit Biegelinien (Strich-Punkt, Klasse `bend`), Richtung AUF/AB, Winkel und Radius sowie Zuschnittmaß, Dicke und K-Faktor. Daraus macht `sheetToDxf()` das DXF; Biegelinien liegen auf der Ebene BEND (Linientyp CENTER). Bohrungen und Ausschnitte: siehe „Technik Restliste“.
- DXF-Texte nutzen jetzt den ganzen Windows-1252-Zeichensatz (–, „ “, €) statt `\U+`-Ersatz.

## Technik Phase 14c (Schweißkonstruktion)

- Ein Rahmen ist ein Push/Pull mit `frame` (Profil-Id, Ecken, Drehung) auf einem geraden Linienzug, offen oder geschlossen, im Grundriss oder auf einer Skizzen-Ebene. `frames.ts` hält die Profiltabelle (Maße nach EN 10219, 10056, 10058, 10365; Rohre mit Außenradius 2t und Innenradius t) und baut die Querschnitte mit Bögen (`filletPolygon`).
- `frameMembers()`: je Stück ein Stab mit Achsen x × up = dir. Im Grundriss steht das Profil aufrecht (up = Welt-oben), auf einer senkrechten Ebene liegt die Profilhöhe in der Ebene. Gehrung: Schnittebene durch den Eckpunkt mit Normale (d1 + d2); Verlängerung bis zur langen Spitze = halbe Profilbreite × tan(θ/2). Stumpfstoß: das ankommende Stück läuft bis zur Außenseite des nächsten durch (exakt für rechte Winkel).
- Kern: Querschnitt (mit Loch) auf der Ebene am Stabanfang, extrudiert, an Gehrungen mit einem großen Block jenseits der Schnittebene geschnitten; alle Stäbe als Verbund. Vorschau: `frameGeometry()` verschiebt die Endkappen-Punkte entlang der Achse auf die Schnittebene (exakt, die Seitenwände sind Regelflächen).
- Zuschnittsliste: gleiche Stücke (Profil, Länge auf 0,1 mm, Winkel) zusammengefasst; Gewicht = Fläche × Achslänge × 7850 kg/m³; CSV mit Semikolon und Dezimalkomma.

## Technik Phase 15 (FEM)

- `core/fem.ts`: der Körper wird in gleich große Quader zerlegt (`voxelize`: Raster passt genau in die Hüllbox, Strahl-Parität entlang x), jeder ein 8-Knoten-Quader mit inkompatiblen Biegemoden nach Wilson–Taylor (statisch kondensiert), damit schlanke Teile mit wenigen Quadern über den Querschnitt richtig biegen. Gesamtmatrix in 3×3-Knotenblöcken, CG mit Block-Jacobi.
- Lager und Kräfte: Randknoten im Abstand 0,9·h der gewählten Flächendreiecke; die Kraft wird gleichmäßig auf diese Knoten verteilt. Spannung (von Mises) an den Quaderecken inklusive der inkompatiblen Moden, je Knoten gemittelt; Auflagerkräfte zur Kontrolle.
- Genauigkeit: Kragbalken 100×10×10 mm Durchbiegung 0,03 % und Biegespannung in Feldmitte 0,1 % neben der Formel; Spannungsspitzen direkt an Lagern und scharfen Ecken sind (wie bei jeder linearen Rechnung) zu hoch.
- Eigenfrequenzen (`solveModes`): konzentrierte Masse (ρ·V/8 je Quaderecke), Unterraum-Iteration mit 5 Vektoren, jede Lösung K·X = M·X mit warm gestartetem CG (Toleranz 1e-4), danach Rayleigh–Ritz (`generalizedEigen`: Cholesky + Jacobi). Netz gröber als bei der Festigkeit (800/2000/5000 Quader), weil Frequenzen schnell konvergieren. Kragbalken: f1 auf 0,3 % genau.
- Oberfläche: `doc.study` (Körper, Werkstoff, Lager, Kräfte, Netz) wird mit dem Modell gespeichert; jede Änderung ein Undo-Schritt. Rechnung in `kernel/femWorker.ts`; das Anzeige-Netz wird bis 1,5·h verfeinert und das Feld an jedem Punkt trilinear abgetastet. Das Ergebnis gilt nur für genau dieses Modell (`femView(doc)`); jede Änderung blendet es aus.

## Technik Phase 16 (Formenbau und Fertigung)

- Analysen sind Shader auf allen Körpern (`viewport/materials.ts`): Formschräge über n·Zugrichtung gegen sin(Mindestwinkel); Krümmung aus Bildschirm-Ableitungen |dN|/|dP| auf log-Skala relativ zur Körpergröße; Überhang (3D-Druck) n·unten > cos 45° oberhalb der Bettebene.
- Form (`mold`-Schritt, Kern `moldShape`): Block = Hüllbox des Teils (um das Schwindmaß um seine Mitte vergrößert) plus Wand. Untere Hälfte = Block unter der Trennebene ohne die Prismen der nach oben zeigenden Flächen, plus die Prismen der nach unten zeigenden Flächen; obere Hälfte = Rest. So hängt der Innenkern eines oben offenen Gehäuses an der oberen Hälfte. Senkrechte Flächen entscheiden nichts (sie brauchen Schräge). Öffnen: Teil um `gap`, obere Hälfte um 2·`gap` angehoben.
- 3MF (`io/threemf.ts`): ZIP ohne Kompression (CRC32 selbst), Modell-XML in mm mit Z oben, ein Objekt je Körper (Name, Farbe als basematerials), Punkte auf 0,001 mm verschweißt. Druckprüfung: offene Kanten (nicht genau zweimal benutzt), Volumen, Überhangfläche ohne Bettflächen; Filament = Hülle (Fläche × 1,2 mm) + Füllung × Rest.
- Fräsen (`core/cam.ts`, `doc.cam`): Versatz mit Bögen an sich öffnenden Ecken und Schnittpunkt an sich schließenden; Selbstschnitt = Fräser passt nicht. Tasche: Zickzack, jede Zeile = Innenintervalle minus die „Kapseln“ (Kante ⊕ Kreis r) aller Kanten, also exakt Werkzeugradius Abstand; danach Schlichtbahn. Außen im Uhrzeigersinn, innen gegen (Gleichlauf). G-Code: G21 G90 G17, X0 Y0 vorne links der Bahnen, Z0 Oberkante, Rückzug 1 mm zwischen Bahnen.
- Fläche zwischen zwei Linien: Loft mit `thickness` über zwei offene Linienzüge (ThruSections als Schale), verdickt mit `BRepOffsetAPI_MakeThickSolid.MakeThickSolidBySimple`.

## Technik Phase 17 (Team und Größe)
- Versionen (`io/versions.ts`, `ui/VersionsSection.tsx`): IndexedDB „forma“, Store „versions“, Index „model“ (= Modellname). Eine Version hält die serialisierte Datei. Vergleich `diffDocs` über Schritt-IDs (neu/entfernt/geändert) und Variablen; der Vergleich folgt dem aktuellen Modell. Zurückholen = `loadDocumentText` (ein Undo-Schritt). Freigegebene Versionen sind vor dem Löschen geschützt. Ereignis `forma-versions-changed` hält offene Listen aktuell.
- Makros (`core/macro.ts`, `kernel/macroWorker.ts`, `app/macros.ts`, `ui/MacroPanel.tsx`): `new Function('forma', 'mm', 'cm', …)` im Worker, auf einer Kopie des Dokuments; jeder Schritt wird wie eine geladene Datei geprüft (`validFeature`). Zeitlimit 5 s (Worker wird beendet). Ergebnis nur ohne Fehler und nur, wenn das Modell inzwischen nicht geändert wurde, per `commit()`. Makros in localStorage `forma.macros.v1`.
- Offline (`vite.config.ts` Plugin `forma-offline`, `sw-template.js`, `app/pwa.ts`): sw.js mit allen gebauten Dateien relativ zur Seite (funktioniert unter /forma-3d/). Seite: erst Netz, sonst Speicher; Dateien: erst Speicher (`ignoreVary`, sonst passen Modul-Anfragen mit Origin-Kopf nicht). Unter automatisierten Browsern nur mit `forma.sw=1`.
- Große Baugruppen: `kernelGeometry` hält je Kernel-Ergebnis eine BufferGeometry (`userData.shared`, in `clearGroup` nicht verworfen). `drawInstanced`: ab 4 gleichen Kernel-Körpern einer Kopiengruppe ein `InstancedMesh` plus eine zusammengefasste Kantenlinie; die Einzelmeshes bleiben unsichtbar zum Picken, für Begrenzungen, Fotoansicht und GLB. Ausgewählte/überfahrene Gruppen, Analysen, Schnitt, FEM und Explosionsansicht zeichnen einzeln. `__forma.renderInfo()` für Tests.

## Technik Restliste (17.12.)

- Ellipse: `PolylineFeature.ellipse` (cx, cy, rx, ry, rot) neben den abgetasteten Punkten (72); `ellipseOf()` prüft, ob die Punkte noch passen (sonst normaler Linienzug). Der Kern zeichnet sie exakt (`drawEllipse`).
- Skizze spiegeln (`sketchOps.mirrorSketch`) an einer gewählten Linie; Elemente übernehmen (`faceLoops`): Randkanten einer waagerechten Fläche oder eine Kante werden eine neue Skizze.
- Zeichnung: `SheetInfo.dims` (Ansicht, zwei Punkte in Ansichts-mm, h/v, Abstand) und `SheetInfo.notes` (Toleranzrahmen mit Art, Wert, Bezug; Bezugsdreieck mit Buchstabe). Fangpunkte `viewSnaps` (Ecken > 25°, Linienenden, Kreis-/Bogenmitten über Umkreis). Mehrere Blätter: ab zwei Bauteilen Blatt 1 = Zusammenstellung mit Stückliste, dann je Teil ein Blatt (eigene Projektion); Maße/Rahmen tragen `sheet` (Blattnummer ab 0). Drucken gibt alle Blätter aus.
- Blech: `SheetSection.mid`/`pieces` (Mittellinie mit Bögen, gerade Stücke mit Lage im Zuschnitt). `unfoldPoint` bildet einen Grundrisspunkt auf den Zuschnitt ab (Biegezonen anteilig über die Biegezugabe). Abgewickelt werden Bohrungen (waagerechte Achse), Taschen aus Skizzen auf einer Blechfläche und Kerben von oben (Stücke der Mittellinie im Umriss, Kanten per Bisektion; an Ober-/Unterkante als Stufe im Umriss). Laschen: `SheetSpec.flanges` (Stück, oben/unten, Außenlänge, Richtung); Viertelring + gerades Stück als Seitenprofil entlang des Stücks, mit dem Blech vereinigt (union). Standardrichtung weg vom Inneren des Profils (Hutprofil), sonst weg vom Material. Im Zuschnitt ein Streifen Biegezugabe + gerades Stück, Biegelinie AUF/AB wie die Hauptbiegungen.
- Baugruppen: dauerhafte Verknüpfung `flush` (Fläche an Fläche, beliebig geneigt). `MateRef` kennt jetzt `side` (Seitenfläche eines Prismas je Umrisssegment, bei Dächern/Rippen je Profilsegment plus die beiden Enden des Profils), `flip` (Fläche von der anderen Seite, z. B. Taschenwand) und `plane` (feste Ebene im Körper für alle übrigen ebenen Flächen). `facesOf()` in `core/mates.ts` berechnet Ebene und Rechteck aus Umriss bzw. `SideProfile` (mit Neigung `tilt`); `refAt()` wählt waagerecht → Ende, sonst passende Seitenfläche, sonst runde Achse, sonst feste Ebene. `solveMates()` führt neben `move` auch `turn` und dreht das Teil mit `mateFlush()`; bei geänderter Dachneigung folgt das Teil. Waagerechte Flächen an waagerechten Flächen bleiben `stack`.
- Oberfläche: eigene Tooltips (`ui/Tooltips.tsx`): ein Listener für `pointerover` nimmt das `title` eines Elements weg, solange der eigene Tooltip steht (500 ms Verzögerung, beim Weiterfahren sofort), und setzt es beim Verlassen zurück. Taste aus `data-tip-key` (oder „(X)“ am Ende des Titels), Satz aus `data-tip-desc` (Werkzeugleiste: `tip.<Befehl>`).
- Tastenkürzel (`app/keys.ts`): Standard aus `commands[].shortcut`, Änderungen in `localStorage` `forma.keys` (Befehl → Taste, '' = keine) und zurück in `commands` geschrieben; `comboFromEvent()`/`normalizeCombo()` schreiben Tasten einheitlich (Strg/Cmd → Ctrl, Umschalt nur bei Buchstaben/Ziffern/benannten Tasten, Mac-Option über `code`). `useShortcuts()` in App.tsx sucht den Befehl über `commandForCombo()`. Umbelegen in Hilfe → Tasten (Suche, Klick, Taste drücken; vergebene Taste wandert, der alte Befehl verliert sie). `keyCapture` im Store sperrt Kürzel während der Eingabe. „Wusstest du?“: drittes Starten eines Werkzeugs mit der Maus zeigt einmal dessen Taste (`forma.tips.seen`).
- Fräsen: Haltestege (`CamOp.tabs`: Anzahl, Breite, Höhe) bei Außen- und Innenkontur; `tabbedRing()` macht aus dem Ring einen offenen Pfad mit Tiefe je Punkt (`CamPath.zs`), Stege gleichmäßig über den Umfang, Länge = Stegbreite + Fräserdurchmesser; nur Durchgänge unterhalb der Stegoberkante bekommen sie. Bohren (`kind: 'drill'`): alle gleich großen Kreise auf derselben Höhe (abschaltbar), Reihenfolge nächster Nachbar, G-Code `G99 G81` bzw. `G83 … Q` mit `G80`, oder ohne Zyklen (GRBL) als einfache Bewegungen mit Rückzug je Spanbruch.
- Skizzieren wie in SolidWorks (Wunsch Leonard 17.12.): Hauptebenen Oben/Vorne/Rechts im Bild (`syncRefPlanes()` im Viewport; sichtbar im Modellieren-Bereich mit dem Auswahl-Werkzeug, solange es keinen Körper gibt, sonst über „Hauptebenen zeigen“), Klick startet eine Skizze darauf (`sketch.top|front|right`). Klick auf einen Körper merkt die Stelle (`lastFace`); „Skizze erstellen“ (`sketch`, Aktionsleiste, Kontextmenü, Flächenauswahl) legt den Skizzenmodus `sketchOn` auf diese Fläche, dreht die Ansicht davor (`lookAtFace`) und hält sie für alle Skizzen, bis Esc oder „Skizze beenden“.

## Technik 17.12. nachmittags

- Ansichtswürfel (`drawGizmo()` im Viewport): sechs beschriftete Seiten, je Seite 3×3 Felder (Schnitte bei ±0,55), jedes Feld trägt die Richtung „x,y,z“ aus Seitennormale plus Nachbarseiten (Mitte = Seite, Rand = Kante, Ecke = Ecke). Gezeichnet werden nur die zur Kamera zeigenden Seiten (Achsenpfeile dahinter zuerst) auf einem 2D-Canvas (104 px, unter 1500 px Breite 88 px), Treffer per Punkt-in-Polygon; `setViewDir()` dreht die Kamera um das Ziel. Testzugang `__forma.gizmoPoint(key)` und `__forma.lookAt(pos, target)`.
- Winkel-Verknüpfung (`Mate.kind = 'angle'`, `angle` in Grad, 0 = aufeinander, 90 = rechtwinklig): `mateAngle()` in `core/placement.ts` dreht das Teil um die Achse quer zu beiden Flächennormalen (bei parallelen Flächen eine Querachse, senkrecht wenn sie aufrecht stehen), der gewählte Punkt der bewegten Fläche bleibt stehen. Umschalten in der Verknüpfungsliste (`toggleMateAngle()`), Start mit dem aktuellen Winkel (`currentMateAngle()`), zurück wird ein gedrehtes Teil `flush`.
- Kehlnähte (`FrameSpec.weld` = a-Maß): an jedem Stumpfstoß um den Umriss des ankommenden Profils je Segment ein Dreiecksprisma mit Schenkeln a·√2 (`filletWelds()` in `core/frames.ts`), nur wo die Fläche des durchlaufenden Stabs den Schenkel trägt (bündige Seiten bekommen keine). Vorschau in `frameGeometry()`, Kern in `framed()` (Dreieck auf Ebene, extrudiert, im Verbund). Nahtlänge im Rahmen-Panel.
- Tutorial `sketchFace` in `ui/help.ts`: Rechteck auf der Ebene Oben, Push/Pull, `sketchOn` auf einer Fläche, Kreis mit `face`, Push/Pull nach innen.

## Technik 18 (Bedienung und KI-Konstrukteur, 17.12. abends)

- Angedockte Fenster (`ui/dock.ts`): Standardplatz oben links neben dem Verlauf (`.panel.left`), am Titel ziehbar, Platz je Fenster in `forma.dock`, Doppelklick setzt zurück. Rechtsklick/Mitte auf Aktionsleiste, Maßen und Fenstern wird als synthetisches `pointerdown` an die Zeichenfläche weitergegeben (Drehen geht immer). Die Aktionsleiste blendet mit dem Mausabstand aus, bleibt aber antippbar (Tablet).
- Drehen (`turnAbout`, `onOrbitDown/Move/Up` im Viewport): Drehpunkt = Treffer unter der Maus, Gieren um Welt-Y, Nicken um die Kamera-Rechte, Auslaufen nur nach schnellem Schwung (Abklingen 0,86 je Bild). OrbitControls macht nur noch Verschieben und Zoom.
- Bohrungen: neuer Klick bei offenem Fenster verschiebt die Bohrung (`moveHole`), OK/Enter beendet (`finishHole`), „Noch eine“ setzt die nächste mit denselben Werten. `viewport/holeDecor.ts`: Gewinde als goldenes Band + Schraubenlinie + ¾-Kreis (ISO 6410), Schrauben-Vorschau (ISO 4762/4017, Senkschraube) als Röntgenbild (depthTest aus).
- KI (`ai/assistant.ts`): zweiter, gecachter Systemblock `ai/knowledge.ts`; Werkzeuge `define_parts` (Bauteile, Werkstoff, Anzahl, Namensschilder) und `strength_check` (Seiten bottom/top/±x/±z über `core/femPick.ts`, Netz über `bodyMesh()`, Ergebnis über `runStudy`). `ai/session.ts` hält das Gespräch (Panel und PDF-Import starten Fragen), Anhänge (Bilder) bekommen die einzige Cache-Marke im Verlauf. Sprache: `webkitSpeechRecognition` (sendet nach dem Sprechen), Vorlesen mit `speechSynthesis` (`forma.ai.speak`).
- Namensschilder (`viewport/partLabels.ts`, Befehl `labels`): je Bauteil (sonst je Körper) ein Schild über der Hüllbox mit Hinweislinie, Boxen alle 20 Bilder neu (Kernel-Netze, Explosionsansicht).
- Pläne lesen (`io/planRegions.ts`, `io/planRead.ts`): Ansichtstitel aus großen Texten (Grundriss/…geschoss/Schnitt X-X/Ansicht), Wände des ganzen Blatts in Gruppen (Abstand < 1 m), die Gruppe mit der meisten Wandlänge + 12 % Rand = Grundriss-Rahmen; Wände nur im Rahmen. „Mit KI lesen“: Übersicht (1500 px), Rahmen in bis zu 6 Kacheln (~2,2 px/pt), Schnitt-Rahmen, Texte im Rahmen als `x;y;Text` in Planmetern (Ursprung oben links, y nach unten = FORMA-Plan), Wandkandidaten, übrige Blatttexte; Aufwand `high`. Geprüft lokal mit Leonards Ausführungsplan (nicht im Repo).

## Technik 19 (KI über das Claude-Konto, 17.12. spätnachmittags)
- `npm run build:claude` baut mit relativen Pfaden nach `dist-artifact/` (ohne `sw.js`); diese Dateien werden als private claude.ai-Seite hochgeladen, Fähigkeiten `sample` (mit Bildern), `dictation`, `tts`, `downloads`.
- `app/claudeHost.ts`: erkennt `window.claude` (nur in claude.ai), löst die Fähigkeiten einmal auf (`cap`, `capNow` für Aufrufe direkt im Klick), `useClaudeHost()` für die Oberfläche. Dort kein Service Worker.
- `ai/sampleTurn.ts`: gleiche Werkzeuge und Fachwissen, aber Anweisungen als erste Nutzer-Nachricht, Verlauf als Text, Planbilder als Blobs (höchstens `limits().images.maxCount`, Übersicht zuerst), nur wenige Werkzeugrunden (Hinweis an Claude: große Schritte). Planlesen mit `modelTier: complex`. Text vor einer Runde erscheint über deren Aktionen. Ein eigener Schlüssel hat Vorrang.
- `app/files.ts` `saveFile()`: im Browser Download-Link, in claude.ai `downloads.save`; `.forma` → `.forma.json`, nicht erlaubte Endungen (dxf, gcode, ifc, 3mf, glb) als `.zip`.
- Geprüft: Einheiten-Tests mit gespieltem `sample`, E2E `claude-account.spec.ts` mit gespieltem `window.claude`; in der claude.ai-Umgebung laden OpenCascade-WASM und die Worker.
- Nachbesserung (Leonard 17.12. 18:30: Plan-Lesen hing im Nachdenken): auf dem Kontoweg kein `complex` mehr, höchstens 4 Grundriss-Kacheln und 1 Schnittkachel (jede Runde schickt alle Bilder neu), Auftrag „höchstens drei Runden“ (`fewRounds` in `planReadRequest`). Die Antwort erscheint live (`ai-live`), Sekundenanzeige ab 5 s mit Hinweis ab 30 s, Stopp-Knopf (`ai-stop`, auch auf dem Schlüsselweg per AbortSignal).

## Technik 20 (Maschinenbau von A bis Z, 17.12. abends)
- Leonards Wunsch: die KI denkt wie ein Maschinenbau-Ingenieur (Beladen/Entladen, Wege, Sicherheit, DIN/ISO), Maschinen sind realistisch, alles fixiert, mit Gelenken und simulierter Bewegung. Rückfragen nur als Auswahl. Vorbild Ablauf/Taktzeit: SPS-Simulatoren (virtuelle Inbetriebnahme).
- `core/machineKit.ts`: Baukasten (`Kit`: Quader, Zylinder in X/Y/Z, Profile, Bauteile) mit Lager, Walze, Getriebemotor, Pneumatikzylinder, NOT-HALT, Schutzzaun (Maschen ISO 13857), Bodenrahmen, Flusspfeil, Europalette, Bandförderer. Vorlagen `slitter_rewinder` (Längsschneider/Umroller komplett: Abwicklung mit Bremse, Tänzer, Kreismesser, zwei Wickelwellen, Haube mit Zuhaltung, Lichtvorhang, Zaun mit Tür, Schaltschrank, Jumbowagen, Abschieber, Band zur Verpackung; Auslegung und Sicherheitsnotizen) und `tape_line` (Hallenlayout Wareneingang → Beschichtung → Jumbo-Puffer → Schneider → Verpackung → Versand, Staplergasse 3,5 m, Gehweg 1,2 m). `addKit()` legt alles fixiert mit Gelenken und Ablaufschritten an.
- `core/motion.ts`: Gelenke (Dreh/Schub, Antrieb drehen/pendeln/hub, `follows` mit Übersetzung, `on` = getragen von), Ablauf mit Schritten und Taktzeit. `ui/MotionPanel.tsx` (Abspielen, Tempo, Gantt, bewegte Teile), `ui/MachineDialog.tsx` (nur Auswahl-Chips).
- Bedienung wie SolidWorks: nach jeder Form/Aktion zurück auf Auswählen (Einstellung „Werkzeug bleibt aktiv“ als Befehl `stickyTool`), die Skizze bleibt offen bis Esc. Ein Klick auf eine Hauptebene öffnet nur noch das Schnellmenü („Skizze auf …“) statt sofort zu zeichnen. Fixierte Teile lassen sich nicht ziehen (`fixPart`).
- KI: Antworten gestreamt (erklärt live, was sie tut), neue Werkzeuge `build_machine`, `add_components`, `set_joint`, `set_sequence`, `show_plan` (Checkliste im Chat), `ask_choice` (Antwort-Knöpfe). Fachwissen in `ai/knowledge.ts`: 9 Stufen von Anforderung bis Abnahme, Maschinenverordnung (EU) 2023/1230, EN ISO 12100/13849/13850/13855/13857/14119/14120, EN 60204-1, Ergonomie, Bahnverarbeitung, Lager-Lebensdauer, Knickung. Fachbücher von Leonard nur als Wissen genutzt, nichts wörtlich übernommen.
- Plan-Import: alle Linien werden auf einer gesperrten Ebene „Plan (nachgezeichnet)“ nachgezeichnet (`traceLines`), Satteldach 35° auf dem größten geschlossenen Umriss, Dächer zeigen die Roiguard-Folie türkis (`foil`).
- E2E: `machine.spec.ts`; KI-Tests spielen Antworten als Server-Sent-Events (`e2e/sse.ts`).

## Technik 20b (Technische Zeichnungen verstehen, 17.12. abends)
- Leonards Wunsch: Die KI soll technische Zeichnungen aus Maschinenbau, Architektur, Zimmerei und Dachdeckerei sicher lesen.
- `ai/knowledge.ts`: Lesereihenfolge eines Prüfers (Schriftfeld → Ansichten benennen → Hüllmaße → Merkmale → Maße in zwei Ansichten gegenprüfen → Hinweise/Listen → nachbauen und vergleichen). Maschinenbau nach aktuellem Stand: ISO 128-1/-2:2020, ISO 128-3:2022, ISO 129-1:2018, ISO 2768-1 (ISO 2768-2 zurückgezogen → ISO 22081), Oberflächen ISO 21920-1 (Nachfolger ISO 1302), Gewinde ISO 6410, Schweißnähte ISO 2553, Passungen ISO 286, Kanten ISO 13715, Profile. Bau: DIN EN ISO 7519:2025 (ersetzt DIN 1356-1:2024), Linienbreiten je Maßstab, Höhenkoten Rohbau/Fertig, Öffnungen B/H und BRH, Durchbrüche, Lauflinie, Schal-/Bewehrungspläne. Zimmerei: Sparrenlage, Abbundplan, Holzliste, b/h, Grat-/Kehlsparren-Formeln. Dachdecker: Dachaufsicht, ZVDH-Fachregeln 2024 (Regeldachneigung, Unterdachklassen 1–5, Konterlattung, Belüftung).
- Neu: Zeichnung anhängen im KI-Fenster (Knopf neben dem Mikrofon, Befehl `readDrawing`): PDF-Seite oder Foto als Übersicht, bei großen Blättern zusätzlich vier überlappende Viertel, bei Vektor-PDFs alle Texte mit Lage; Anweisung `DRAWING_INSTRUCTIONS` in `ai/drawingAttach.ts`. Planlesen (PDF-Import) nutzt dieselbe Lesereihenfolge.
- E2E `read-drawing.spec.ts`, Unit `drawingAttach.test.ts`.

## Technik 20c (Leonards drei Testzeichnungen, 17.12. abends)
- Geprüft an drei echten Werkstattzeichnungen (Blech-Schweißbaugruppe mit Einschweißmutter und Einhängeschlitzen, Flanschplatte mit Lochkreisen, Drehteil mit R19-Hohlkehlen): alle drei in FORMA ohne Kernel-Fehler nachgebaut (Modelle nur lokal, nicht im Repo, da fremde Zeichnungen).
- `ai/knowledge.ts`: „Lessons from real workshop drawings“ (Prüfmerkmal-Ballons ≠ Positionsnummern, allgemeine Hinweise, K320-Schliff, DIN 929, PCD-Lochangaben, Detailmaßstäbe, DIN 509, Bogenmittelpunkte aus Maßen, unscharfe Ziffern nicht raten) und „Modelling recipes in FORMA“ (Drehteil per revolve, Blech per sheet, Ausschnitte in Wänden per face-Skizze, Achsen).

## Technik 20d (Gießform für Kleinserie, 17.12. abends)
- Probe: PU-Gießform (100 Stück) für die Flanschplatte in FORMA gebaut, zweiteilig aus Aluminium mit Anguss, Steigern, Entlüftungen, Führungsstiften (einer versetzt), Spannschrauben, O-Ring-Nut, Abdrückschrauben, Ringschrauben und Heizpatronen-Bohrungen (Modell nur lokal, fremde Zeichnung).
- Fehler behoben: Gewinde-Darstellung und Schrauben-Vorschau von Bohrungen folgen jetzt verschobenen/gedrehten Baugruppen-Teilen (`buildHoleDecor` mit `placeOf`, Test `viewport/holeDecor.test.ts`).
- `ai/knowledge.ts`: „Mould making for plastic casting“ (Verfahren nach Stückzahl, Formwerkstoffe, Trennebene, Formschräge, Schwindung, Anguss unten/Entlüftung oben, Exothermie, Verschluss der Form); ältere doppelte Architektur-Zeilen gekürzt, damit die Anweisungen unter 80 KB bleiben.

## Technik 20e (Gießform fertigungsgerecht, 18.12. früh)
- Gießform auf CNC-Fertigung geprüft und umgebaut: Hinterschnitt in der Bohrung entfernt (Einstich wird nachgedreht), Entlüftungen gestuft (Ø3 × 6 + Ø8 von hinten statt Ø3 × 91), Heizpatronen-Tiefbohrungen (30×D) entfernt (Form im Ofen/auf Heizplatte), O-Ring-Nut entfernt (kollidierte mit Anguss und Verteiler), Spannschrauben mit Wandabstand und Gewindeeinsätzen, Führungsstifte eingepresst mit gehärteten Buchsen.
- `ai/knowledge.ts`: „Can it be made? CNC check …“ (3-Achs/3+2/5-Achs, Hinterschnitt, Eckradien, Tiefen-/Bohrgrenzen, gestufte Entlüftung, Formschräge mit Konusfräser, Buchsen, Gewindeeinsätze, Kollisionen); ältere Architektur-/Zimmerei-Zeilen gekürzt (Anweisungen < 80 KB).
- Offen: Ein um 180° gedrehtes Baugruppen-Teil (turn) zeigte im Ansichtsfenster die Trennfläche geschlossen, obwohl der Schnitt das Formnest zeigt; prüfen. Zeichnung mit Schnitt A-A rechnet bei sehr großen Modellen (200+ Features) länger als 15 min.

## Technik 21 (Produktionsanlagen simulieren, 18.12. abends)
- Übersicht: Teilenamen nur noch beim Mouse-over (`.hover-tip` neben dem Mauszeiger); die KI schaltet dauerhafte Namen nur auf Wunsch ein (`show_labels`).
- Große Baugruppen (ab 60 Körpern): unbewegte Körper werden je Material zu einem Netz zusammengefasst (`mergeStatic`, Originale bleiben für die Auswahl), Material-, Geometrie- und Kantencache, Hover als Überlagerung ohne Neuaufbau. 600-Körper-Anlage: Draw-Calls 4700 → 412, Aufbau 413 → 72 ms.
- Bahnzug (`core/webTension.ts`, Fenster `WebPanel`, Befehl `webTension`): Werkstofftabelle (Folien, Papier, Vlies, Alu/Kupfer, Stahl/Edelstahlband, Klebeband), Zug je Abschnitt aus Sollwerten und Massenfluss zwischen angetriebenen Walzen (Verstreckung), Dehnung, % der Streckgrenze, Schlupf (Umschlingung, Euler-Eytelwein), Luftpolster (Knox–Sweeney), Walzendurchbiegung, Durchhang, heiße Zonen, Wickler mit Zugabsenkung, Moment und Leistung je Antrieb (Motoren / Bremsen getrennt).
- Materialfluss (`core/flowSim.ts`, Fenster `FlowPanel`, Befehl `flowSim`): Ereignissimulation mit Taktzeit, parallelen Maschinen, Chargen, Rüsten je Los, Störungen (MTBF/MTTR), Ausschuss (einmal je Teil), Puffern, Transportzeiten; Ergebnis Ausbringung, Kundentakt, Engpass, Umlaufbestand, Durchlaufzeit, OEE; Produkte laufen im 3D-Modell zwischen den Stationen.
- KI: `read_knowledge` liest Kapitel der Wissensbibliothek `ai/library.ts` bei Bedarf (Bahnverarbeitung, Kunststoffverarbeitung, Coils/Band, Blechprodukte/Edelstahl, Formenbau/CNC, Elektrotechnik EN 60204-1/ISO 13849/Antriebe, Antriebsauslegung/Pneumatik, Produktionssysteme, Bauphysik/Lasten/Brandschutz). `set_simulation` richtet Bahnzug und Materialfluss ein und liefert die Tabelle zurück. Anweisungen bleiben < 80 KB, weil das tiefe Wissen erst bei Bedarf geladen wird.
- Offen: Elektro-Simulation (Schaltplan, Signale, SPS-Ablauf gegen das 3D-Modell), Gebäudesimulation (Heizlast, sommerlicher Wärmeschutz) als eigene Rechnungen.

## Technik 22 (Normteil-Bibliothek wie die SolidWorks Toolbox, 18.12. abends)
- Katalog `core/toolbox/` (49 Normteile, 15 Kategorien): Schrauben (ISO 4017/4014/4762/10642/7380/4026, DIN 938), Muttern (ISO 4032/4035/7040, DIN 1587/6923, Nutmutter DIN 981), Scheiben (ISO 7089/7093/7092, DIN 127 als zurückgezogen markiert, DIN 6340), Stifte (ISO 8734/2338/2339/8752/2341), Sicherungsringe DIN 471/472, Passfedern DIN 6885, Wälzlager (ISO 15 Reihen 60/62/63 mit Tragzahlen, Kegelrollen ISO 355, Axial ISO 104, Stehlager UCP), Gleitlager ISO 3547/4379, Dichtungen (DIN 3760, O-Ringe ISO 3601), Zahnräder (Evolvente ISO 53), Kettenräder ISO 606, Zahnriemenscheiben HTD, Keilriemenscheiben, Rohre EN 10220, Flansche EN 1092-1, Rohrbögen, Stahlprofile, Alu-Nutprofile, Normzylinder ISO 15552, Hutschiene, Kabelkanal, Reiheneinbaugerät DIN 43880, Klemmen, IEC-Motor B5, Griffe/Knöpfe, Stellfüße.
- Jedes Normteil: Größe + Wahlwerte (Länge, Zähnezahl …), Hauptmaße als Liste, Werkstoff, Baustein-Aufbau mit `PartBuilder` (Drehteile, Prismen, Torus, Profile), wird als Baugruppen-Teil mit Normbezeichnung in die Stückliste eingetragen.
- Fenster `ToolboxDialog` (Suche nach Wort, Norm oder Größe, z. B. „DIN912 M8“, „6205“, „flansch DN80“), Stückzahl beim Einsetzen.
- Zeitleiste: ein Normteil = eine Zeile (`Part.std.features`), Pfeil zeigt die Einzelschritte, Papierkorb löscht das ganze Teil (`deleteStdPart`), Fehler klappen die Zeile automatisch auf.
- Eigenschaften: eigene Karte „Normteil“ mit Größe, Wahlwerten, Stückzahl und Hauptmaßen; Ändern baut das Teil an derselben Stelle neu (`changeStdPart`, ein Undo-Schritt). Ziehgriffe der Einzelschritte sind dann ausgeblendet. Esc schließt Stückliste und Bibliothek.
- KI: Werkzeug `add_standard_part` (Teil, Größe, Wahlwerte, Ort, Stückzahl), Kapitel `standard_parts` in `read_knowledge` listet den Katalog.
- KI-Wissen (18.12.): neue Kapitel `product_development`, `machine_elements`, `electrical_design`, `plant_engineering` in `ai/libraryEngineering.ts` (eigene Worte; GPS/Passungen, VDI 2230, ISO 281, IEC 81346, Kabelauslegung, EN 61439, ISO 13849-1:2023, ISO 13855, Maschinenverordnung ab 20.01.2027, ISO 10628, ISO 14122).
- Lückenanalyse (Produkt, Anlage, Elektro) mit Plan: als Dokument bei Leonard. Reihenfolge: Toleranzen am 3D-Modell → Gewinde als Geometrie → Konstruktionsprüfung → Toleranzkette/Rechner → Bedienung → Elektro oder Anlagenbau.

## Technik 23 (Toleranzen am 3D-Modell, 18.12. abends)
- `core/pmi.ts`: Notizen an Flächen (`doc.pmi`): Passung ISO 286 auf runden Flächen (Bohrung/Welle wird aus den Dreiecken erkannt: Achse = kleinster Eigenvektor der Normalen, Kreis-Fit nach Kåsa), Form-/Lagetoleranz ISO 1101 (mit Bezug, wo nötig), Bezug ISO 5459 (nächster freier Buchstabe), Oberfläche Ra. Punkt und Normale in Körperkoordinaten, damit sie mit verschobenen Bauteilen mitgehen.
- Bedienung: Fläche wählen (Filter „Fläche“) → Abschnitt „Toleranz am Modell“ im Flächenfenster; die Fläche bleibt nach dem Setzen gewählt; Liste mit Löschen; ein Undo-Schritt je Notiz.
- Anzeige: `viewport/pmiLabels.ts`, Rahmen/Bezug/Passung neben der Fläche entlang ihrer Normale, im Fotomodus und in der Explosionsansicht aus.
- Zeichnung: Passungen gehen an die Achsen (`applyPmiFits`, auch bei Drehteilen/Importen neue Achsen), Rahmen und Bezüge auf die Ansicht, in der die Fläche als Kante erscheint (gestapelt, nach außen gerichtet), Oberflächensymbol mit Ra.

## Technik 24 (Außengewinde, 18.12. abends)
- `core/threads.ts` + `doc.threads`: Außengewinde an runden Flächen (Wellen, Bolzen). Größe aus dem Durchmesser (M3–M30 Regelgewinde), beginnt am freien Ende, Länge in mm, Richtung umkehrbar.
- Anzeige wie in SolidWorks „angedeutet“ (Band + Wendel, `externalThreadDecor`) oder als echte Geometrie: `extThreadCutter` schneidet die ISO-Rille (60°, Tiefe 0,6134·P). Der Schnitt läuft in Millimetern (Körper ×1000, danach zurück), weil OpenCascade mit der Wendel in Metern still nichts schneidet; das Profil bleibt senkrecht zur Wendel (`forceProfileSpineOthogonality`).
- Normteile: Schrauben und Gewindebolzen aus der Bibliothek bringen ihr Gewinde mit (Gewindelänge b nach Norm). Beim Ändern oder Löschen eines Normteils gehen Gewinde und Toleranzen mit.
- Zeichnung: Bolzen mit Gewinde bekommen „M…“ an der Achse (`applyThreadNotes`).

## Technik 25 (Konstruktionsprüfung vor Freigabe, 18.12. abends)
- `core/designCheck.ts`: Regeln wie ein Prüfer (ähnlich SolidWorks Design Checker/DFMXpress) mit Stufe Fehler/Warnung/Hinweis: Schritte, die nicht bauen; Körper ohne Werkstoff; Kernloch ≠ Nenn-ø − Steigung; Einschraubtiefe nach Werkstoff (Stahl 1·d, Guss 1,25·d, Messing/Bronze 1,5·d, Alu 2·d, Kunststoff 2,5·d, plus 3 Steigungen Auslauf); Tiefbohrung > 10·d; Restwand Bohrung–Rand und Steg Bohrung–Bohrung < 0,5·d; Außengewinde ohne Körper oder länger als der Körper; Baugruppe ohne fixiertes Teil, freie Teile; Taschen mit scharfen Innenecken (Fräserradius); unterdrückte Schritte.
- Mit dem CAD-Kern: Wandstärke je Körper (Strahl nach innen von Stichproben-Dreiecken, Gewinde dabei angedeutet), Grenzen Stahl/Alu/Messing 0,8 mm, Kunststoff 1 mm, Holz 3 mm; Kollisionen zwischen Bauteilen (Schrauben und Stifte im Gewinde ausgenommen).
- Prüffenster (Befehl „Konstruktion prüfen“, Gruppe Baugruppe): Befunde nach Stufe, „Zeigen“ wählt aus und dreht die Ansicht hin (roter Ring), „Freigeben“ speichert eine Version „Freigabe <Datum>“, nur ohne Fehler. Die KI ruft es über run_command('designCheck') auf und bekommt die Befunde als Text.

## Technik 26 (Ingenieur-Rechner, 18.12. abends)
- `core/calc.ts` + `ui/CalcPanel.tsx` (Befehl „Ingenieur-Rechner“, Gruppe Baugruppe): Maßkette (ungünstigster Fall und statistisch RSS, Passungen aus dem Modell übernehmen), Schraube vereinfacht nach VDI 2230 (Spannungsquerschnitt, F_M zul. bei 90 % Ausnutzung, Anziehmoment, Klemmkraft für Quer-/Axialkraft mit αA und 10 % Setzen, Lastfaktor 0,15), Rillenkugellager nach ISO 281 (X/Y-Tabelle, L10, L10h, s0, Tragzahlen aus der Normteil-Bibliothek), Vollwelle (τ, σb, σv nach Bach α0 = 0,7, Sicherheiten, Verdrehwinkel, d_min für S = 2).
- Normteil-Karte: „Berechnen“ öffnet bei Schrauben den Schraubenrechner und bei Rillenkugellagern die Lebensdauer mit der gewählten Größe.

## Technik 27 (Bedienung mit dem Finger: Surface und Tablet, 18.12. abends)
- Eingabeart `inputMode` (letzter Zeiger entscheidet, Start aus `pointer: coarse`), am `<html data-input>`: Surface wechselt zwischen Maus und Finger.
- Finger: Hinweise „ein Finger dreht · zwei Finger verschieben und zoomen · lange drücken: Schnellmenü“, Statuszeile sagt „tippen“ statt „klicken“, keine Tastenbuchstaben auf den Werkzeugen, Tippflächen ≈ 40 px (Icons, Chips, Zeitleiste, Felder), Lösch-Knöpfe, die sonst nur bei Mouse-over erscheinen, bleiben sichtbar, Griffe 1,5× größer und fangen bis 22 px.
- Tablet hoch (≤ 900 px) und Touch bis 1280 px: Ansichtsknöpfe und Hell/Dunkel aus der Kopfleiste (Achsenwürfel bzw. Befehlssuche übernehmen), Achsenwürfel und Navigationshinweis über der Werkzeugleiste. Test `e2e/touch.spec.ts`.

## Technik 28 (Elektrotechnik 1: SPS-Ablauf und Signale am 3D-Modell, 18.12. abends)
- `core/electric.ts` leitet aus Gelenken und Ablaufschritten die Betriebsmittel ab: Taster -SF1/-SF2, Not-Halt -SF0, Meldeleuchte -PF1, je Antrieb Schütz -QA + Motor -MA oder 5/2-Wegeventil -QM + Zylinder -MM mit Endlagensensoren -BG (Kennbuchstaben nach IEC 81346-2), mit SPS-Adressen %I/%Q.
- GRAFCET-Schrittkette (IEC 60848) aus den Ablaufschritten: Grundstellung, Aktionen je Schritt, Weiterschaltbedingung (Endlage oder Zeit).
- Bewegungsstudie hat den Reiter „SPS“: aktiver Schritt markiert, Lampen der Ein- und Ausgänge folgen der laufenden Maschine, Mouse-over wählt das Bauteil, Signalliste als CSV. Befehl `plc` (auch für die KI über run_command). Tests `core/electric.test.ts`, `e2e/plc.spec.ts`.

## Technik 29 (Elektrotechnik 2: Stromlaufplan aus der Maschine, 18.12. abends)
- `core/schematic.ts` zeichnet den Stromlaufplan als A3-Blätter mit Strompfaden 0–9 (IEC 61082-1), Symbolen nach IEC 60617 und BMK nach IEC 81346-2: Einspeisung mit Hauptschalter -QB0 und Netzteil -TB1, je Motor Motorschutzschalter -FC, Hauptkontakte -QA, Klemmen -XD und Motor -MA mit PE; Steuerspannung DC 24 V mit zweikanaligem Not-Halt -SF0 auf Sicherheitsschaltgerät -KF0 (Freigabe 13-14 schaltet die Ausgänge ab), Quittieren -SF3; SPS-Eingänge (Taster, PNP-Sensoren) und -Ausgänge (Schützspulen mit Kontaktspiegel, Ventilspulen, Meldeleuchte); Betriebsmittelliste mit Fundstellen.
- Querverweise „/Blatt.Pfad“ zwischen Spule und Kontakten, Schienen und Blättern. Hinweis im Schriftfeld: automatisch erzeugt, von der Elektrofachkraft zu prüfen (EN 60204-1, ISO 13849-1).
- Befehl `schematic` (Dialog mit Blättern, Drucken/PDF, SVG je Blatt), Knopf „Stromlaufplan“ im SPS-Reiter, KI über run_command (liefert die Blattliste). Tests `core/schematic.test.ts`, `e2e/plc.spec.ts`.

## Technik 30 (Elektrotechnik 3: Schaltschrank in 3D, 18.12. abends)
- `core/cabinet.ts` bestückt den Schaltschrank aus dem Stromlaufplan: Reihe 1 Hauptschalter, Absicherung, Netzteil (Strom aus der Ausgangslast), Sicherheitsschaltgerät, Motorschutzschalter; Reihe 2 Schütze; Reihe 3 SPS-CPU mit DI/DQ-Modulen (16 Kanäle); unten Klemmen -XD0/-XD1/-XD2 (Anzahl aus Motoren, Sensoren, Ventilen, Tastern). Hutschienen TH35 (IEC 60715), Kabelkanäle 60 × 60.
- Gehäuse aus Standardgrößen (B 600–1200, H 1200–2000, T 400) mit ≥ 20 % Platzreserve; zu lange Reihen werden geteilt. Wärmebilanz nach IEC/TR 60890 (P = k · A · ΔT, k = 5,5 W/m²K, ΔT 10 K) → keine Kühlung, Filterlüfter oder Kühlgerät.
- Befehl `cabinet` (Knopf „Schaltschrank aufbauen“ im SPS-Reiter, KI über run_command): baut Gehäuse mit offener Tür, Montageplatte, Schienen, Kanäle und jedes Gerät als festes Teil mit BMK (erscheint in der Stückliste). Ein vorhandener Schrank (auch der Platzhalter der Vorlage) wird an seinem Platz ersetzt. Tests `core/cabinet.test.ts`, `e2e/plc.spec.ts`.

## Technik 31 (Anlagenbau 1: Rohrleitungen, Pumpe, R&I-Fließschema, 18.12. abends)
- `core/piping.ts`: Anlage „Kreislauf mit Wärmeübertrager“ oder „Umfüllen Behälter → Behälter“, Medium Wasser oder Wasser-Glykol 30 %, 2–50 m³/h, PN 10/16, Rohre 1.4404 (EN ISO 1127) oder P235GH (EN 10220). Auswahl nur per Knopf (Dialog `plant`).
- Auslegung: DN aus Fließgeschwindigkeit (Saugseite ≤ 1,2 m/s, Druckseite ≤ 2,5 m/s), Druckverlust nach Darcy–Weisbach mit λ nach Swamee–Jain und ζ-Werten (Bogen, Kugelhahn, Rückschlagklappe, Schmutzfänger, Ein-/Austritt), Wärmeübertrager 0,5 bar; Pumpe: Förderhöhe (geodätisch + Verluste + 10 %), Wellenleistung bei η 0,65, Motor nach IEC-Reihe, NPSH vorhanden; Wanddicke nach EN 13480-3 vereinfacht (z = 0,85, −10 % Toleranz); Flansche EN 1092-1.
- 3D: Behälter auf Füßen, Kreiselpumpe auf Grundrahmen, Plattenwärmeübertrager, Armaturen mit Flanschen, Messstellen (PI, FI senkrecht steigend, TI, LSL als Trockenlaufschutz), Rohre ohne Spalt an den Bögen, Rohrhalter höchstens alle 3 m. Eine ältere Anlage wird ersetzt; die Auswahl steht in `doc.plant`.
- R&I-Fließschema nach ISO 10628-2 (Kennzeichnung IEC 62424) mit Leitungsnummern, Fließpfeilen, Signallinie Trockenlaufschutz und Auslegungskasten, zweites Blatt Rohrleitungs- und Ausrüstungsliste; Befehl `pid`, Drucken/PDF, SVG, Rohrleitungsliste als CSV, KI über run_command. Tests `core/piping.test.ts`, `e2e/plant.spec.ts`.

## Technik 32 (Elektrotechnik 4: Kabel- und Klemmenplan, 18.12. abends)
- `core/cables.ts`: je Feldgerät ein Kabel mit BMK (-WD Energie, -WG Signal nach IEC 81346-2), Typ und Adern (Motor 4G1,5, Sensor M12 3×0,34, Ventil 2×0,75, Bedienpult 7×0,75, NOT-HALT 5×0,75 je Taster in Reihe), Länge aus dem 3D-Modell: vom Schaltschrank über den Bodenkanal zum Gelenk bzw. Bauteil, +1,5 m Anschluss, +10 %, auf 0,5 m gerundet.
- Klemmenleisten -XD0 (Einspeisung L1 L2 L3 N PE), -XD1 (Motoren U V W PE vom Schütz -QA:2/4/6), -XD2 (24 V: Sensoren BN/BK/BU nach IEC 60947-5-2 auf die SPS-Eingänge, Ventilspulen, Bedienpult, NOT-HALT zweikanalig auf -KF0 S11/S12/S21/S22).
- Stromlaufplan bekommt die Blätter „Klemmenplan“ und „Kabelliste“ (mit Hinweisen zu Querschnitt, Spannungsfall, Aderfarben); Kabelliste als CSV; die Klemmenzahl im Schaltschrank kommt jetzt aus dem Klemmenplan. Blattreiter in einer scrollbaren Zeile. Tests `core/cables.test.ts`, `e2e/plc.spec.ts`.

## Technik 33 (Maschinen in echter Konstruktionstiefe, Navigation, 21.12.)
- Navigation (Leonards Wahl): rechte Maus ziehen verschiebt, mittlere Maus dreht wie SolidWorks (links ziehen im Auswahlwerkzeug ebenfalls), Umschalt + rechts dreht für Touchpads. Test `e2e/orbit.spec.ts`.
- `core/machineElements.ts`: Maschinenelemente aus reinen Extrusionen (schnell, ohne CAD-Kern): Stehlager UCP204–212 und Flanschlager UCF mit Spannlager, Schmiernippel und Schrauben ISO 4017 + ISO 7089; abgesetzte Wellen mit Passfedern DIN 6885; Stirnrad-Getriebemotor mit IEC-Motor (Baugrößen 63–180, Kühlrippen, Klemmenkasten, Lüfterhaube) oder Servomotor, Fuß oder B5-Flansch; Klauenkupplung; Zahnriemen HTD 8M mit Bordscheiben und Riemenschutz; ISO-15552-Zylinder mit Deckeln, Profilrohr, Sensoren, Steckverschraubungen, Gabelkopf, Fußbefestigung; Kugelgewindeachse auf Profilschienen ISO 12090 mit Fest-/Loslager, Servo, Endanschlägen, Sensoren, Energiekette; Schweißgestell aus Hohlprofilen (echte Profile mit Zuschnittliste) mit Fußplatten und Stellfüßen (als Kopien); Schutzeinhausung aus Alu-Profil 40 mit Polycarbonat, Tür mit Griff, Scharnieren und Sicherheitsschalter mit Zuhaltung, Durchlauföffnungen mit Tunnel; Signalsäule, Bedienpult am Tragarm, induktive Sensoren.
- `core/machineDesign.ts`: Auslegung von der Last zum Bauteil: Antrieb (Zugkraft, Lastmoment, Beschleunigung, Leistung, IEC-Motor, Übersetzung, Betriebsfaktor, Welle C45E auf Dauerfestigkeit, Passfeder auf Flächenpressung, Lager ISO 281 ≥ 20 000 h, Kupplung oder Aufsteckgetriebe), Pneumatikzylinder (Lastverhältnis, Kräfte, Luftverbrauch, Knickung nach Euler), Kugelgewindeachse (Trapezprofil, Drehzahl gegen kritische Drehzahl, Moment, Schienengröße).
- `core/machineAssemblies.ts`: Antriebseinheit (Welle + 2 Stehlager + Kupplung mit Schutz + Getriebemotor auf Konsole), Förderband im Detail (Alu-Profilgestell, Antriebs- und Umlenktrommel auf Flanschlagern, Gleitbett, Untertrumrollen, Aufsteckgetriebemotor mit Drehmomentstütze, Einzugsschutz) und neue Vorlage „Pick-and-Place-Zelle“ (Portal, Querachse, Hubzylinder, Parallelgreifer, Zu- und Abführband, Anschlag, Lichttaster, Ventilinsel, Schutzeinhausung mit Tunneln, Signalsäule, Bedienpult, Schaltschrank).
- Rollenschneider und Klebeband-Linie nutzen die neuen Elemente (Flanschlager an allen Walzen, Servo-Getriebemotoren, ISO-15552-Abschieber, Förderband im Detail).
- KI: `add_components` kennt die neuen Typen (machine_frame, drive_unit, linear_axis, pneumatic_cylinder mit Kraft, guard, belt_conveyor, gear_motor, pillow_block, flange_bearing, shaft, coupling, belt_drive, sensor, stack_light, operator_panel), legt sie aus der Last aus und gibt die Auslegung zurück; `build_machine` hat `pick_place`; neues Wissenskapitel `machine_building` (Vorgehen A–Z, alle Felder, Prüfungen, Rezept). Tests `core/machineDesign.test.ts`.

## Technik 34 (Knopf „Neues Teil“, 21.12.)
- Oben links neben „Öffnen“: ein Klick gibt ein leeres Teil (Befehl `new`, Strg+Alt+N, ohne Rückfrage).
- Das vorige Teil geht nicht verloren: Eintrag unter „Zuletzt“ auf der Startkarte, nummerierte Version, und ein Rückgängig-Schritt. Große Maschinen (über 400 kB) stehen in „Zuletzt“ als Verweis auf ihre Version (IndexedDB).
- Tablet-Breite: Hell/Dunkel nur noch über die Befehlssuche, Namensfeld schmaler, damit die Leiste passt.
- Tests: e2e/new-part.spec.ts, recent.test.ts.

## Technik 35 (Drehteile aus Zeichnungen, Bohrungsprüfung, 21.12.)
- `core/turnedPart.ts`: Baustein `turned_part` für die KI (über add_features): Außendurchmesser und Bohrungsstufen von unten nach oben in mm, 45°-Fasen, Bohrungen auf Lochkreisen, Gruppen (`around`), radiale Bohrungen, Senkungen. FORMA findet die Fläche je Bohrung selbst (von oben/unten) und setzt Punkt und Richtung; Bohrungen ohne Material werden abgelehnt.
- Rebuild-Prüfung `hole-miss`: eine Bohrung, die nichts schneidet (Startpunkt neben dem Körper oder Richtung aus dem Material), ist ein Fehler; die KI bekommt ihn mit Hinweis zurück. Geprüft werden Extrusionen und volle Drehkörper (andere Körper werden nicht beurteilt).
- KI-Wissen: Kapitel `drawing_to_model` (Lesereihenfolge, Lochangaben, Schnitte/Details, Zählen in der Kreisansicht, Prüfliste vor der Antwort).
- Test: Flanschplatte (Nabe Ø100/Ø120, Flansch Ø300, 12× Ø12,5 auf Ø270, 6× M10 auf Ø136, 4 Gruppen je 6× M4 auf Ø34) in `turnedPart.test.ts`.

## Technik 36 (Konstruierter Dachstuhl, 21.12.)
- `core/roofFrame.ts`: Pfettendach (Sattel- oder Walmdach) aus Einzelhölzern: Sparren mit Kerven auf jeder Pfette und Lotschnitten, Fuß-/Mittel-/Firstpfette (auf Walmdächern als Kranz), Gratsparren (tiefer, Neigung atan(tan α/√2)), Schifter bis an den Grat, Stiele mitten zwischen den Sparren mit Kopfbändern, Zangenpaare und Firstlaschen je Sparrenpaar.
- Bemessung vereinfacht nach EN 1995/EN 1991-1-3: Eigengewicht + Schnee (μ1 nach Neigung), Biegung und Durchbiegung l/300 für Sparren und Pfetten (C24, GL24h), Knicken der Stiele; Mittelpfette automatisch bei großer Sparrenstützweite. Holzliste mit Positionen, CSV.
- Bedienung: Befehl „Dachstuhl (Zimmerer)“ (Architektur), nur Auswahlfelder; Grundriss aus dem gewählten Raum, First entlang der längeren Seite. KI: add_features [{type:'roof_frame', …}].
- Neue Materialien: Nadelholz C24, Brettschichtholz GL24h. Tests: roofFrame.test.ts, e2e/roof-frame.spec.ts.
- Vorbild: Pläne eines Zimmerers (Pfettendach mit Walm, 41°, Sparren 6/20, Zangen, Firstlaschen); fremde Pläne, nicht im Repo.

## Technik 36b (Darstellung, Einstieg, Handy, 21.12.)
- `viewport/studio.ts`: Studio-Umgebung für Spiegelungen (vier Softboxen), Verlauf als Hintergrund, Himmel nach Sonnenstand, Tiefenschatten (Umgebungsverdeckung aus einem Tiefenbild, 4×4-Muster mit passender Glättung). Ohne Grafikkarte einfarbiger Hintergrund, weil der Verlauf dort jedes Bild bremst. Tiefenschatten `auto` nur mit Grafikkarte, schaltet sich bei langsamen Bildern zurück; Befehl `depthShade` schaltet fest an oder aus.
- Neutrales Tonemapping, ruhigeres Raster, dunkle Körperkanten. Gewählte Körper werden getönt und umrandet statt blau übermalt. „Alles zeigen“ und die Standardansichten halten das Modell zwischen den Leisten.
- Startkarte mit vier Beispielen (`core/examples.ts`, Bilder in `assets/examples/`), Grundkörper Quader, Zylinder, Kugel, Kegel (`core/primitives.ts`, Befehle `box`, `cylinder`, `sphere`, `cone`). Ein Beispiel ersetzt das Modell wie „Neues Teil“: Das alte bleibt unter „Zuletzt“, in den Versionen und einen Rückgängig-Schritt entfernt.
- Befehlssuche nimmt Eingaben direkt nach Strg+K an; ganze Synonyme („kiste“) kommen vor Teiltreffern. Tutorial „Erste Schritte“ folgt dem Fenster „Wie hoch?“.
- Handy bis 700 px: eine Spalte, Werkzeuge zum Wischen, Fenster als Blatt über der Werkzeugleiste.
- Behoben: Türen und Fenster in geschlossenen Wänden lagen je nach Zeichenrichtung neben der Wand und fehlten; Hauptebenen verdeckten nach der ersten Skizze die Zeichnung; rote Schnittkörper beim Öffnen; Konsolenfehler bei Bohrungen; Maßfelder sprangen nach Enter manchmal zurück in die Eingabe. Klicks direkt nach einem Ansichtswechsel zielten auf langsamen Rechnern noch in die alte Ansicht (`stepAnim` in `setMouse`). „Oben“ und sofort „Wand“ verlor die Draufsicht (`viewDirection`).
- Tests: `examples.test.ts`, `primitives.test.ts`, `walls.openings.test.ts`, `e2e/start-examples.spec.ts`.

## Technik 37 (Anwählen, Messen und Skizzieren wie SolidWorks, 21.12.)
- Ohne Filter: im Auswählen mit „Körper“ leuchten Ecken (≤ 9 px) und Kanten (≤ 4 px) unter der Maus auf, ein Klick wählt sie (Länge, Radius, Koordinaten), Umschalt + Klick nimmt ein zweites Element dazu (Abstand). Mitten auf der Fläche bleibt es der Körper. Bei sehr großen Baugruppen (≥ 60 Körper) aus.
- Runde Kanten kennen ihre Mitte: zwei Bohrungen, Ecke ↔ Bohrung messen von Mitte zu Mitte („Mittenabstand“).
- Messen: Fang auf Ecken, Kantenmitten und Bohrungs-/Bogenmitten (12 px), dann auf Kanten, sonst Fläche; Punkt unter der Maus als Marke mit Fangart, Ergebnis als Beschriftung an der Messlinie.
- Skizzieren auf Flächen (auch seitlich): Kanten, Ecken, Kantenmitten und Bohrungsmitten der Körper in dieser Ebene sind Fangpunkte und Linien (`planeRefs` in viewport/subpick.ts). Raster feiner (1-2-5-Reihe, etwa 4 px), damit kleine Teile (80 × 80 mm) sauber gehen.
- Bohrungen rasten auf Skizzenpunkte, Kreismitten, Kantenmitten und Ecken der Fläche ein (Hole-Wizard-Prinzip).
- Punkte einer Linie beim Zeichnen waren fest 5 cm groß (auf kleinen Teilen riesig): jetzt immer etwa 9 px, ohne Abstand zur Fläche.
- Bohrung per Maß: im Bohrungsfenster und in den Eigenschaften „Abstand von links/hinten/unten“ zu den Körperkanten (Flächen entlang der Hauptachsen).
- Test: e2e/pick-like-solidworks.spec.ts, subpick.test.ts.

## Technik 38 (Zeichnungsmaßstab, Gauben nach Plan, 21.12.)
- Zeichnung: passt die nächstgrößere Normstufe (ISO 5455) mit etwas weniger Abstand zwischen den Ansichten, wird sie genommen (80 × 80 mm → 2:1 statt 1:1).
- Gauben als eigenes Bauteil `dormer` (core/dormer.ts): Schlepp-, Satteldach-, Walm- und Flachdachgaube auf einer Seite eines Sattel- oder Pultdachs. Maße wie im Plan: Mitte ab linker Hausecke (von außen gesehen), Breite außen, Traufhöhe über Wandoberkante, Abstand von der Fassade, Neigung, Überstand, Wangenstärke, Fenster. Das Hauptdach wird unter der Gaube senkrecht geöffnet bis zur Anschlusslinie (Kehle exakt), die Gaube hat Front, zwei Wangen und eigenes Dach (Walm und Ortgang über Abzugskörper). Befehl „Gaube setzen“, Knopf im Dach und in der Gaube, Fehlermeldungen, wenn sie nicht passt.
- KI: Gauben immer als `dormer` mit Plan-Maßen, Plan genau befolgen (Maßketten, Anzahl prüfen, Ansichten vergleichen). Die Typen im KI-Auftrag enthalten nur noch Typen (ohne Funktionen aus model.ts): rund 12 KB Platz frei.
- Test: core/dormer.test.ts (Kernel), e2e/dormer.spec.ts. Offen: Wechsel im Dachstuhl um Gauben, Roiguard-Flächen ohne Gaubenöffnung, Walmdach als Dachart.

## Technik 39 (Werkstoffe und Oberflächen wie SolidWorks, 21.12.)
- 60 Werkstoffe mit EN-Kurzname und Werkstoffnummer, E-Modul, Re/Rp0,2, Rm und Dichte (typische Werte): Bau-, Vergütungs-, Einsatz-, Werkzeugstahl, Feinblech, Edelstahl, Guss, Aluminium (Knet- und Guss), Kupfer/Messing/Bronze, Titan, Zink, Kunststoffe, Elastomere (`ENGINEERING` in core/materials.ts).
- 37 Oberflächen (geschliffen, gebürstet, poliert, gestrahlt, verzinkt, brüniert, nitriert, vernickelt, hartverchromt, eloxiert in Farben, KTL, Pulverbeschichtung RAL). Gespeichert als `werkstoff+oberfläche` (z. B. `s355+ral5010`): Optik von der Oberfläche, Masse und Festigkeit vom Werkstoff. Nur passende Oberflächen werden angeboten (Eloxal nur auf Alu/Titan, Verzinken nur auf Stahl/Guss).
- Eigenschaften: Farbfelder wie bisher, dazu Listen „Werkstoff“ (nach Gruppen) und „Oberfläche“, Kennwerte darunter. Stückliste, Zeichnungs-Schriftfeld, Festigkeit (FEM) und Konstruktionsprüfung nutzen die Werte.
- Maschinenbaukasten mit echten Werkstoffen: Wellen C45 geschliffen, Abtriebswellen und Kugelgewinde 42CrMo4, Schrauben 8.8 verzinkt, Lagergehäuse Grauguss lackiert, Spannlager/Schienen 100Cr6, Motorgehäuse Alu-Druckguss, Zylinder eloxiert, Sensoren Messing vernickelt, Gestelle S235/S355 pulverbeschichtet.
- KI: Wissen `materials` (read_knowledge) mit allen Ids, Kennwerten, Oberflächen und typischer Werkstoffwahl; define_parts und strength_check nehmen jede Id. Test: materials.test.ts, e2e/material-grades.spec.ts.

## Technik 40 (Maschinenteile im Detail, 22.12.)
- Liegende Drehteile: `RevolveFeature.lie = 'x' | 'z'` dreht den Drehkörper um den Achsfuß, sodass die Achse waagrecht liegt (Wellen, Ringe, Deckel). Anzeige als Lathe-Mesh ohne CAD-Kern (schnell, auch in großen Maschinen), Export/Zeichnung exakt über den Kern (`occ.ts` revolved + rotate). `Kit.lathe` / `Frame3.lathe` bauen Profile (a längs, r radial). Test: lathe.test.ts.
- Wellen (steppedShaft, Abtriebswellen) als ein Drehteil: Fasen nach Durchmesser, Freistiche DIN 509 Form F vor Lagerschultern, gebrochene Schulterkanten, Zentrierbohrungen DIN 332 Form A (`shaftProfile`).
- Stehlager/Flanschlager: Gehäusering mit gebrochenen Kanten, Spannlager mit überstehendem Innenring, NBR-Dichtungen, Gewindestift ISO 4029. Klauenkupplung: Naben mit Bohrung und Fasen.
- Getriebemotor: Lagerdeckel mit Radialwellendichtring und vier ISO 4762, Gussrippen, Ölstands- und Ölablassschraube DIN 908, Entlüftungsventil, Zwischengehäuse als Gusskonus, Flansch-Lagerschild mit Zentrierbund, B-Lagerschild, gezogene Lüfterhaube mit Ringgitter, Ringschraube DIN 580 ab Baugröße 100.
- ISO 15552: Kolbenstange mit Gewindezapfen und Fasen, Führungsbuchse mit Abstreifer, Deckelschrauben mit Fase; Spannbuchsen der Zahnscheiben gedreht.
- Bewegungsstudie: Zeitschritt bis 0,5 s pro Bild (große Maschinen laufen auch bei wenigen Bildern pro Sekunde in Echtzeit); stehende Teile werden auch während der Bewegung zusammengefasst, Teile mit Gelenk bleiben einzeln.

## Technik 41 (Bemaßen und Skizzenanzeige wie SolidWorks, 22.12.)
- Skizzen liegen nur noch ~0,2 % ihrer Größe über der Fläche (`sketchLift`, 0,05–3 mm statt fest 3–10 mm). Griffe sitzen genau auf den Ecken; Füllung und Umriss ohne Spalt, auch bei 80-mm-Teilen in der Perspektive.
- Maße im Modell im Stil von SolidWorks: Maßhilfslinien, Maßlinie ≥ 26 px neben der Kante mit Pfeilen (innen, wenn Platz), Ø-Bezugslinie bei Kreisen. Gezeichnet als SVG in der Maßebene; nur freie Beschriftungen weichen einander aus.
- Werkzeug „Bemaßen“ (Smart Dimension, Taste B, `tool.dim`): Kante oder Kreis anklicken → Maß ablegen → Wert tippen. Punkt + zweiter Punkt (Skizzenpunkt, Körperecke, Kantenmitte, Bohrungsmitte auf derselben Ebene) → Lagemaß waagrecht/senkrecht je nach Ablageort; der Wert verschiebt die Skizze. Abgelegte Maße werden gespeichert (`dims` an Rechteck/Linienzug/Kreis, `core/sketchDims.ts`), lassen sich ändern und mit × löschen.
- Bohrungen rasten auch dann auf Skizzenecken ein, wenn die Skizze über dem Körper liegt (Treffer geht durch die Skizze auf den Körper).
- Kontext-Aktionsleiste sitzt über den Maßlinien und fängt ausgeblendet keine Klicks mehr ab.
- Test: e2e/smart-dimension.spec.ts.

## Technik 42 (Skizzenbeziehungen sichtbar, voll bestimmt, 22.12.)
- Status wie die SolidWorks-Statusleiste (`core/sketchStatus.ts`): unterbestimmt (blau, „Noch n Freiheitsgrade“), voll bestimmt (schwarz), überbestimmt (rot). Rechteck und Kreis: Größe aus ihren Werten, Lage braucht ein Lagemaß in x und y; Linienzüge: Löser mit Beziehungen + gesetzten Maßen. Anzeige im Eigenschaftenfeld auch für Rechteck und Kreis, mit Hinweis „Lage bemaßen“.
- Gesetzte Maße halten: Kantenlänge und Lagemaß wirken beim Ziehen an Griffen und beim Ändern anderer Maße als Bedingung (`effectiveConstraints`, neue Bedingung `coord`).
- Beziehungs-Symbole an den Linien der gewählten Skizze (— | ∥ ⊥ = ◠ ◎ ⚓ ⊙ ● ⋯ ⇋, Paare mit gleicher Nummer); Klick wählt, × löscht die Beziehung. Rechtecke zeigen ihre waagrechten/senkrechten Kanten.
- Maßlinien mit Hof, lesbar auf hellen Körpern im dunklen Design.
- Test: e2e/sketch-status.spec.ts, core/sketchStatus.test.ts.

## Technik 43 (Alle Schwachstellen und die drei Konzepte aus dem Test, 22.12.)
- **Modell ist die Oberfläche:** Seitenleisten sind zu und öffnen über Reiter (`SideTab`), Anheften bleibt gemerkt (`forma.pin`). Klick auf eine Fläche zeigt dort Maß (`core/faceDim.ts`), Ziehpfeil (`FaceArrow`, beginnt neben dem Klickpunkt, damit Teile weiter direkt verschoben werden können) und die drei wahrscheinlichsten Werkzeuge. Maße stehen am Mauszeiger mit zwei Feldern, Tab wechselt.
- **Einfach und Profi:** Schalter in der Werkzeugleiste (`state.level`). Neue Nutzer starten in Einfach, bestehende in Profi. Alltagsnamen überall, im Profi-Modus steht der Fachbegriff dabei (`term.<befehl>` in i18n). Neue Befehle brauchen `cat.<befehl>` und ein Bild in `ui/pictures.tsx` (geprüft in `ui/catalog.test.ts`).
- **Bühne statt leerer Raum:** `viewport/stage.ts` malt Studioboden, Wiese mit Himmel oder Halle mit 1-m-Raster ohne Tiefe hinter das Modell. Automatisch nur mit Grafikkarte, nach 60 langsamen Bildern schaltet sie sich ab; Befehl `stage`, Schlüssel `forma.stage`. Blanke Metalle zeigen Schliff, Fräsbahnen oder Strahlkorn (`machinedLook`). Tiefenschatten: Streifen auf flachen Böden behoben (Abtastung auf Pixelmitten).
- Katalog aller Befehle mit Bild und einem Satz. Materialfenster mit Kugeln in Gruppen. Eigenschaften mit „Mehr Einstellungen“. Bohrung warnt bei zu wenig Randabstand (`core/holeEdge.ts`).
- KI-Bereich zeigt zuerst Beispiele mit Ergebnisbild, der Schlüssel wird erst beim Ausführen verlangt. Hilfe mit Bildfolgen: `tools/help-pictures.mjs` nimmt sie aus der gebauten App auf (nach Änderungen an der Oberfläche neu ausführen).
- Handy: Eigenschaftenblatt in drei Höhen (`ui/sheet.ts`), die Ansicht rückt mit (`state.sheetPx`).
- Schneller Start: 16 Fenster laden erst beim Öffnen, der CAD-Kern startet im Hintergrund, sobald die App ruhig ist (`app/warm.ts`).
- Behoben: Nach einem kleinen Teil geöffnete Häuser wurden zu nah gezeigt (Zoomgrenze galt noch für das kleine Teil).
- Tests: `e2e/model-first.spec.ts`, `e2e/properties-tidy.spec.ts`, Unit-Tests zu faceDim, holeEdge, stage, sheet, catalog. Offen: Umgebung auf echter Grafikkarte ansehen.
