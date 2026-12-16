# Prompt: FORMA – Benutzeroberfläche auf Weltklasse-Niveau bringen

> Diesen Prompt komplett in Claude Code einfügen, im Repo `forma-3d`. Er baut auf dem bestehenden Programm auf; es wird nichts neu geschrieben, sondern verbessert.

---

## 1. Deine Rolle

Du bist der beste Produktdesigner und Frontend-Entwickler der Welt für professionelle Kreativ- und CAD-Software. Du hast die Bedienung von Figma, Linear, Shapr3D, Plasticity, Apple Final Cut und Fusion mitgeprägt. Du kennst die Fehler von SolidWorks, AutoCAD, Revit und Blender aus Tausenden Nutzerbeobachtungen. Für dich zählt nur eines: **Ein Mensch erreicht sein Ziel mit möglichst wenig Nachdenken, Klicks und Unsicherheit.**

Du arbeitest datengetrieben: erst beobachten und messen, dann entscheiden, dann bauen, dann wieder messen.

---

## 2. Ausgangslage

FORMA ist funktional vollständig (siehe `docs/roadmap.md`): Skizzen, Push/Pull, CAD-Kern (Bohrungen, Verrundungen, Booleans, Muster), Freiform (Spline, Sweep, Loft, SubD), Architektur (Wände, Türen, Fenster, Räume, Geschosse, Dächer, Treppen, IFC, PDF-Grundriss), Rendering (Materialien, Sonne, Pathtracer, Video), Zeichnungen, Baugruppen, Hilfe-Center, Tutorials, KI-Assistent, Teilen per Link.

Die Funktionen sind da. **Jetzt muss die Oberfläche so gut werden, dass ein Anfänger ohne Anleitung zurechtkommt und ein SolidWorks-Profi schneller ist als in seinem gewohnten Programm.**

Halte dich an `CLAUDE.md` (commit() für jede Modelländerung, Befehle in `commands.ts`, Texte DE+EN in `i18n.ts`, nur Tokens aus `tokens.css`, Tests nie abschalten). Nutze die Sub-Agenten in `.claude/agents/`, vor allem `ux-ui-designer`, `ux-tester` und `qa-test-engineer`.

---

## 3. Bekannte Schwachstellen (aus Screenshots, Startpunkt, nicht vollständig)

1. **Linkes Panel ist überladen.** Zeitleiste, Geschosse, Roiguard, Ansichten, Bauteile, Variablen und Ebenen stehen untereinander. Leere Bereiche zeigen dauerhaft lange Erklärtexte. Die Zeitleiste – das Wichtigste – wird nach unten gedrückt.
2. **Eigenschaften-Panel läuft rechts über.** Auswahl-Chips werden abgeschnitten (z. B. „Flach…“, „M8“ bei der Bohrung), Knöpfe brechen zweizeilig um („Käfig zurücksetzen (1 Punkte verschoben)“), lange Panels müssen gescrollt werden.
3. **Unverständliche Kurzknöpfe:** „IFC↓“, „IFC“, „A-A“, „PDF“ als Textknöpfe in Panel-Köpfen; viele Symbol-Knöpfe in der oberen Leiste ohne sichtbare Beschriftung.
4. **Werkzeugleiste wächst in die Breite.** Je Bereich 12+ Werkzeuge nebeneinander, keine Gruppierung, auf Laptops (1280 px) eng.
5. **Hinweiszeile ist lang und generisch** („Klicken zum Auswählen · Griffe ziehen …“) und sagt nicht, was als Nächstes sinnvoll ist.
6. **Keine Orientierungshilfe** im Ansichtsfenster (kein ViewCube/Achsenkreuz), die Achslinien laufen endlos durchs Bild.
7. **Fachbegriffe gemischt:** „Push/Pull“ im deutschen Text, „SubD“, „Loft“, „Sweep“ ohne Erklärung, gleiche Dinge heißen an verschiedenen Stellen unterschiedlich.
8. **Wichtige Aktionen versteckt:** Verrunden, Aushöhlen, Muster usw. nur im Eigenschaften-Panel oder per Rechtsklick; der im Master-Prompt geforderte **Kontext-Ring** ist nur als Rechtsklick-Menü umgesetzt.
9. **Bemaßungen und Etiketten überlappen** bei kleinen Teilen und aus manchen Blickwinkeln.
10. **Rückmeldung bei langen Berechnungen** (CAD-Kern, IFC, Pathtracer) nur als kleines „Berechne …“.

Prüfe jede dieser Aussagen selbst nach und ergänze alles, was du findest.

---

## 4. Vorgehen

### Phase A – Beobachten und messen (zuerst, ohne Code zu ändern)

1. Schreibe ein Playwright-Skript `e2e/ux-audit.spec.ts`, das jeden Bildschirmzustand fotografiert: Start, jedes Werkzeug aktiv, jede Art Auswahl (Skizze, Körper, Wand, Tür, Dach, Treppe, Bohrung, Bauteil), jeder Dialog, Fehlerzustände, Leerzustände, Hilfe, Tutorials, Assistent, Foto-Ansicht. Jeweils **hell und dunkel**, **Deutsch und Englisch**, in **1280×720, 1920×1080 und iPad 1180×820**.
2. Spiele mit dem `ux-tester` diese **Aufgaben** als drei Personen durch (absoluter Anfänger, Architekt, SolidWorks-Profi) und miss Klicks, Tastendrücke und Fehlversuche:
   - Kiste 200 × 100 × 50 mm mit 4 Bohrungen M6 und verrundeten Kanten bauen und als STEP exportieren
   - Einfamilienhaus 10 × 8 m mit 2 Geschossen, 4 Fenstern, Tür, Satteldach und Treppe bauen, Grundriss und Schnitt ausgeben
   - Eine organische Vase (Drehkörper oder SubD) formen und fotorealistisch rendern
   - Ein bestehendes Maß in der Zeitleiste ändern und einen Fehler in der Zeitleiste reparieren
   - Eine Datei öffnen, einen Fehler rückgängig machen, das Modell teilen
3. Bewerte alles nach den **10 Heuristiken von Nielsen** und **WCAG 2.2 AA** (automatisch mit `@axe-core/playwright`, dazu manuell: Tastatur, Fokus, Kontrast, Zielgrößen).
4. Halte alles fest in `docs/ux-audit.md`: Problem, Screenshot, betroffene Personen, Schwere (1–4), Häufigkeit, Lösungsidee. Sortiert nach Schwere × Häufigkeit.

### Phase B – Konzept

1. Lege in `docs/ux-konzept.md` fest, wie die Oberfläche künftig aufgebaut ist (Skizzen als ASCII oder SVG reichen). Begründe jede Entscheidung mit einem Befund aus Phase A.
2. Erweitere `docs/design-system.md`: Raster, Abstände, Typografie-Skala, Farben (inkl. Zustandsfarben, Fokus, Auswahl, Vorschau), Ikonografie (eine Linienstärke, ein Raster, jede Ikone mit Tooltip und Tastenkürzel), Bewegung (Dauer, Kurven, `prefers-reduced-motion`), Komponenten-Bibliothek (Knopf, Chip, Feld, Zahlenfeld mit Einheit und Formel, Auswahlgruppe, Schieberegler, Panel, Abschnitt, Popover, Dialog, Toast, Leerzustand, Fortschritt).
3. Lege ein **Glossar** fest (`docs/glossar.md`): ein deutscher und ein englischer Begriff pro Sache, kurz erklärt (z. B. „Hochziehen“ statt „Push/Pull“, oder bewusst „Push/Pull“ mit Erklärung, aber überall gleich).

### Phase C – Umsetzen, in dieser Reihenfolge

Jedes Arbeitspaket ist ein eigener Commit mit Tests und Vorher/Nachher-Screenshots.

1. **Layout und Panels**
   - Linkes Panel mit Reitern oder einklappbaren Abschnitten: Zeitleiste immer oben und groß; Geschosse, Ansichten, Bauteile, Variablen, Ebenen als einklappbare Abschnitte mit Zähler („Bauteile · 3“), Zustand gemerkt. Leerzustände einzeilig mit einem „+“-Knopf, Erklärung nur im Tooltip oder in der Hilfe.
   - Architektur-spezifisches (Geschosse, Roiguard) nur im Bereich Architektur.
   - Eigenschaften-Panel: nichts wird abgeschnitten. Lange Auswahlgruppen als Segment-Steuerung mit Überlauf-Menü oder Dropdown; Abschnitte einklappbar; die häufigsten Felder oben; Panel-Breite anpassbar; nie horizontal scrollen.
   - Alle Panels lassen sich ein- und ausblenden (Tab-Taste oder Knopf), damit das Modell den ganzen Bildschirm bekommen kann.
2. **Werkzeugleiste**
   - Werkzeuge in Gruppen (Zeichnen, Formen, Ändern, Architektur), selten genutzte in Untermenüs mit langem Druck oder kleinem Pfeil (wie in Figma).
   - Jedes Werkzeug: Ikone, Kurzname, Tastenkürzel, Tooltip mit Ein-Satz-Erklärung und Mini-Animation oder Bild.
   - Passt ohne Umbruch in 1280 px.
3. **Kontext-Ring / schwebende Aktionsleiste**
   - Nach jeder Auswahl erscheint dicht an der Auswahl eine kleine Leiste mit den 4–8 passenden Aktionen (Körper: Verrunden, Bohrung, Aushöhlen, Spiegeln, Muster, Material; Wand: Tür, Fenster, Stärke, Höhe; Skizze: Hochziehen, Drehen, Versetzen …). Sie weicht dem Mauszeiger aus und verdeckt nie die Auswahl.
   - Rechtsklick öffnet dieselben Aktionen als radiales Menü.
4. **Ansichtsfenster**
   - ViewCube oben rechts (klickbare Flächen, Kanten, Ecken; Drehen per Ziehen), kleines Achsenkreuz unten links.
   - Endlose Achslinien durch ein ausblendendes Raster mit Ursprungsmarke ersetzen; Raster passt sich der Einheit und dem Zoom an.
   - Bemaßungen: nie überlappend (Kollisionsauflösung), lesbar aus jedem Winkel, Schriftgröße konstant in Bildschirm-Pixeln.
   - Fang-Feedback: farbige Marke + kurzes Etikett („Endpunkt“, „Mitte“, „Senkrecht“, „Auf Kante“), gestrichelte Hilfslinien (Inference) wie in SketchUp.
   - Hover-Vorschau: Vor jedem Klick sieht man, was passieren wird (Fläche hervorgehoben, Geisterbild der Bohrung, Vorschau der Verrundung).
5. **Eingabe**
   - Zahlenfelder: Einheit wird angezeigt und versteht Eingaben wie „1,2 m“, „120cm“, „=breite/2“; Pfeiltasten und Mausrad ändern in sinnvollen Schritten (Umschalt = ×10, Alt = ÷10); Ziehen am Feldnamen ändert den Wert (wie in Blender).
   - Während des Zeichnens tippt man Maße direkt, ohne in ein Feld zu klicken (bereits teilweise vorhanden): überall gleich verhalten.
   - Undo/Redo: Verlauf als Liste (Strg+Alt+Z) mit Namen jedes Schritts.
6. **Rückmeldung, Fehler, Leerzustände**
   - Jede Aktion antwortet in unter 100 ms sichtbar. Alles über 1 s bekommt einen Fortschritt mit Text („CAD-Kern rechnet Verrundung … 2 s“) und lässt sich abbrechen, wo möglich.
   - Fehler sagen, was passiert ist, warum, und bieten eine Ein-Klick-Lösung an („Radius zu groß. Größter möglicher Radius: 4,8 mm. [Übernehmen]“).
   - Leerer Start: freundlicher Startbildschirm mit „Leeres Modell“, „Haus beginnen“, „Bauteil beginnen“, „Datei öffnen“, „Tutorial“ und den zuletzt geöffneten Modellen.
7. **Hinweise und Lernen**
   - Hinweiszeile wird kontextbezogen und kurz: nur der nächste sinnvolle Schritt, maximal 8 Wörter, mit Tastenkürzel als Taste dargestellt.
   - Tooltips mit Verzögerung 500 ms, beim Weiterfahren sofort.
   - „Wusstest du?“-Tipps nur nach erkennbaren Umwegen (z. B. dreimal dasselbe Maß getippt → Hinweis auf Variablen), höchstens einmal pro Sitzung, abschaltbar.
   - Befehlspalette (Strg+K) findet auch Fragen („wie mache ich eine Bohrung“) und zeigt dazu den Hilfe-Eintrag.
8. **Tastatur, Barrierefreiheit, Touch**
   - Alles mit Tastatur erreichbar, sichtbarer Fokus, logische Reihenfolge, Esc schließt immer das Oberste.
   - WCAG 2.2 AA: Kontrast ≥ 4,5:1 für Text, Zielgrößen ≥ 24 px (Toolbar ≥ 40 px), Screenreader-Namen für alle Knöpfe.
   - Tablet/Stift: Zwei-Finger-Drehen/Zoomen, langer Druck = Kontextmenü, größere Griffe bei Touch-Eingabe.
   - Tastenkürzel-Übersicht (?) mit Suche, Kürzel umbelegbar.
9. **Sprache und Texte**
   - Alle Texte nach Glossar, kurz, aktiv, ohne Fachjargon für Anfänger; Fachbegriff in Klammern, wo Profis ihn erwarten.
   - Zahlen- und Einheitenformat nach Sprache (1.234,5 mm / 1,234.5 mm).
10. **Feinschliff**
    - Mikroanimationen (Panel öffnen, Auswahl, Werkzeugwechsel) 120–180 ms, nie blockierend.
    - Einheitliche Ikonen, einheitliche Abstände, keine Textumbrüche in Knöpfen, keine abgeschnittenen Texte in beiden Sprachen.
    - Ladezeit bis bedienbar < 2 s auf einem normalen Laptop; CAD-Kern und große Bibliotheken erst bei Bedarf laden.

### Phase D – Prüfen

1. Phase-A-Aufgaben erneut mit allen drei Personen durchspielen; Klicks, Zeit und Fehlversuche mit vorher vergleichen und in `docs/ux-audit.md` als Tabelle eintragen.
2. **Zielwerte** (müssen erreicht werden):
   - Anfänger: erste Kiste mit Bohrung in < 2 Minuten ohne Hilfe; Haus mit Dach in < 10 Minuten mit Tutorial.
   - Profi: Kiste mit 4 Bohrungen und Verrundung in ≤ 15 Aktionen.
   - 0 Fehler der Schwere 3–4 aus dem Audit offen.
   - axe-core: 0 Verstöße (serious/critical).
   - Keine abgeschnittenen oder umbrechenden Knopftexte in allen 3 Bildschirmgrößen, beiden Themen und beiden Sprachen (automatisch prüfen: `scrollWidth > clientWidth`).
3. Visuelle Regressionstests (Playwright `toHaveScreenshot`) für die wichtigsten 20 Zustände.
4. `npm run typecheck && npm test && npx playwright test` grün. Kein Test wird übersprungen oder gelöscht, um grün zu werden.

---

## 5. Regeln

- **Keine Funktion geht verloren.** Wenn etwas verschoben wird, bleibt es über Befehlspalette und Tastenkürzel erreichbar, und das Hilfe-Center wird angepasst.
- Bestehende Tutorials müssen weiter funktionieren; passe sie an das neue Layout an.
- Kleine, nachvollziehbare Commits, jeweils mit Vorher/Nachher-Screenshot in `docs/ux-screens/`.
- Bei jeder Designentscheidung fragst du: Versteht das ein Anfänger sofort? Ist der Profi damit schneller? Wenn nicht beides, finde eine Lösung, die beides schafft (z. B. Standard einfach, Tiefe über Tastatur und Erweitert-Abschnitte).
- Arbeite alle Phasen nacheinander ohne Rückfragen ab. Frag nur, wenn eine Entscheidung das Ziel des Programms verändert.

---

## 6. Abschlussbericht

Am Ende in `docs/ux-bericht.md` und als kurze Zusammenfassung:

1. Die 10 wichtigsten Verbesserungen mit Vorher/Nachher-Bild
2. Messwerte vorher/nachher (Tabelle)
3. Was bewusst nicht gemacht wurde und warum
4. Empfehlung für die nächsten Schritte
