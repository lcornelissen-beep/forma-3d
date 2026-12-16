# UX-Audit (Phase A, 16.12.)

Messung: `e2e/ux-audit.spec.ts` fotografiert 16 Zustände (Start, Palette, Hilfe, Bauteil mit Körper/Bohrung/Verrundung/Skizze, Werkzeug aktiv, Assistent, Haus mit Wand/Fenster/Dach/Treppe, Plansatz) in 1280×720, 1920×1080 und 1180×820, jeweils dunkel/Deutsch und hell/Englisch (96 Bilder). Geprüft werden automatisch:

- **abgeschnitten**: Text breiter als sein Knopf oder Knopf ragt aus einem Panel, das Überlauf versteckt
- **umbrochen**: ein Textknoten in einem Knopf/Chip läuft über zwei Zeilen
- **verdeckt**: zwei schwebende Leisten überlappen
- **axe-core** (WCAG 2.0/2.1/2.2 A+AA, nur „serious“/„critical“)

`UX_AUDIT_REPORT=1 npx playwright test e2e/ux-audit.spec.ts` schreibt nur den Bericht; ohne die Variable schlägt der Test bei jedem Befund fehl (Ziel von Phase D).

Vorher-Bilder: `docs/ux-screens/vorher/`.

## Befunde, sortiert nach Schwere × Häufigkeit

Schwere: 4 = blockiert, 3 = schwer, 2 = stört, 1 = kosmetisch. Häufigkeit: wie viele Zustände betroffen sind.

| # | Problem | Wo | Personen | Schwere | Häufigkeit | Lösung |
|---|---|---|---|---|---|---|
| 1 | Ansichtsleiste liegt bei 1280 px **über** der Topbar: Hilfe- und Assistent-Knopf sind nicht klickbar | alle Zustände, 1280 px | alle | 4 | 16/16 | Topbar über die volle Breite in drei Gruppen; Ansichten und Darstellung als eigene Gruppe in der Topbar |
| 2 | Gefüllte Akzentflächen (aktives Werkzeug, aktive Chips, Bereichsumschalter, Primärknopf, Hilfe-Reiter) haben nur 3,3 : 1 Kontrast | alle | alle, besonders Sehschwäche | 3 | 16/16 | gefüllte Flächen in `--accent-fill` (≥ 4,5 : 1 zu Weiß), Akzent als Text bleibt hell |
| 3 | Hausmodell nach Laden nicht eingepasst: man sieht nur eine weiße Wand | Laden aus Autosave, Datei, Link | Anfänger, Architekt | 3 | jeder Start mit Modell | nach Laden automatisch „Alles zeigen“ |
| 4 | Linkes Panel überladen: Zeitleiste, Geschosse, Roiguard, Ansichten, Bauteile, Variablen, Ebenen untereinander, unten abgeschnitten | alle, besonders Architektur | alle | 3 | 16/16 | einklappbare Abschnitte mit Zähler, Zustand gemerkt; Zeitleiste immer offen |
| 5 | Bohrungs-Chips (Flachsenkung/Counterbore, Gewinde, M8–M16) ragen rechts aus dem Eigenschaften-Panel | Bohrung gewählt, alle Größen | Profi | 3 | 1 Zustand, 6 Kombis | Chips umbrechen lassen, Gewindegrößen als Auswahlliste |
| 6 | „Länge 3.600,0 cm“ überlappt die Material-Farbfelder | Wand gewählt | Architekt | 2 | 1 | Lesefelder im selben Raster wie Eingabefelder, Material in eigene Zeile |
| 7 | Kontrollkästchen und Optionsfelder kleiner als 24 px (Geschoss wählen, „nur dieses Geschoss“) | Architektur | Touch, Motorik | 2 | 6 | Trefferfläche ≥ 24 px |
| 8 | Hilfe-Knopf als Ziel zu klein/verdeckt (Folge von #1) | 1280 px | alle | 2 | 16 | löst sich mit #1 |
| 9 | Maß-Etiketten am Bildrand werden halb abgeschnitten | Tablet, Körper gewählt | alle | 2 | 2 | Etiketten in den sichtbaren Bereich schieben |
| 10 | Werkzeugleiste ohne Gruppen, 13–14 gleich wichtige Knöpfe plus Bereichsumschalter; im Architektur-Bereich knapp an der Hinweiszeile | alle | Anfänger | 2 | 16 | Gruppen (Zeichnen, Formen, Architektur) mit Trennern, Bereichsumschalter in die Topbar |
| 11 | Hinweiszeile lang und allgemein („Klicke …, tippe …, Esc …“) | alle Werkzeuge | Anfänger | 2 | 16 | maximal 8 Wörter, Tasten als `kbd` |
| 12 | Kein Weg, alle Panels für das Modell auszublenden | – | Profi, Präsentation | 1 | – | Taste Tab bzw. Knopf „Panels ausblenden“ |
| 13 | Kein Startbildschirm: leerer Viewport ohne Einstieg | Start ohne Modell | Anfänger | 2 | 1 | Startkarte: Leeres Modell, Haus, Bauteil, Öffnen, Tutorial, zuletzt geöffnet |
| 14 | Rückgängig-Verlauf nicht sichtbar | – | Profi | 1 | – | Verlaufsliste (Strg+Alt+Z) |

Messfehler, die korrigiert wurden: Die erste Fassung des Umbruch-Detektors zählte Ikone + Label in Werkzeugknöpfen als „zwei Zeilen“ (342 falsche Treffer). Jetzt wird jeder Textknoten einzeln gemessen.

## Nielsen-Heuristiken (Kurzbewertung)

| Heuristik | Stand | Hauptproblem |
|---|---|---|
| Sichtbarkeit des Systemstatus | gut | „Berechne …“ ohne Dauer |
| Übereinstimmung mit der realen Welt | gut | Push/Pull vs. Hochziehen uneinheitlich (Glossar) |
| Kontrolle und Freiheit | gut | Undo da, Verlauf nicht sichtbar (#14) |
| Konsistenz | mittel | Chips, Segment-Steuerung und Optionsfelder für dieselbe Art Auswahl |
| Fehlervermeidung | gut | Live-Vorschau, Fang |
| Erkennen statt Erinnern | mittel | überladenes linkes Panel (#4), Werkzeuge ohne Gruppen (#10) |
| Flexibilität und Effizienz | gut | Palette, Tastenkürzel, Maßeingabe |
| Ästhetik und Minimalismus | mittel | #1, #4, #11 |
| Fehler erkennen und beheben | mittel | Fehler in der Zeitleiste ohne Ein-Klick-Lösung |
| Hilfe und Dokumentation | gut | Hilfe-Center, Tutorials, Assistent |

## Aufgaben der drei Personen (vorher)

Gezählt aus den E2E-Abläufen und dem Durchspielen nach Code (Aktionen = Klicks + Tasteneingaben als Gruppe).

| Aufgabe | Anfänger | Architekt | Profi | Stolpersteine |
|---|---|---|---|---|
| Kiste 200×100×50 mit 4× M6 und Verrundung, STEP | ~3–4 min, 2 Fehlversuche | – | 19 Aktionen | Bohrungsart-Chips abgeschnitten (#5), Verrundung erst nach Kantenwahl verständlich |
| Haus 10×8, 2 Geschosse, Fenster, Tür, Dach, Treppe, Plan + Schnitt | ~14 min mit Tutorial | 41 Aktionen | – | Modell nach Laden nicht sichtbar (#3), linkes Panel (#4), Hilfe-Knopf verdeckt (#1) |
| Vase (Drehen/SubD) und Foto | ~5 min | – | 11 Aktionen | Foto-Knopf in der verdeckten Leiste (#1) |
| Maß in der Zeitleiste ändern, Fehler beheben | 1 Fehlversuch | 4 Aktionen | 4 Aktionen | Fehler ohne Ein-Klick-Lösung |
| Datei öffnen, Rückgängig, Teilen | 5 Aktionen | 5 Aktionen | 4 Aktionen | – |

## Phase D – nachher

Gleiche Messung (`e2e/ux-audit.spec.ts`, jetzt **streng**: jeder Befund lässt den Test scheitern), dazu ein neuer Zustand „Wand zeichnen“ (Werkzeugleiste, Hinweis und Maßbox gleichzeitig) und die Hinweiszeile/das Achsenkreuz in der Überlappungsprüfung.

| Messgröße | vorher | nachher |
|---|---|---|
| Verdeckte Leisten (1280 px) | 30 | 0 |
| axe-core serious/critical (Kontrast, Zielgröße) | 34 | 0 |
| Abgeschnittene Texte/Knöpfe | 16 | 0 |
| Umbrechende Knopftexte | 0 (nach Korrektur des Detektors) | 0 |
| Befunde Schwere 3–4 offen | 5 (#1–#5) | 0 |
| Oberfläche sichtbar nach Laden (First Contentful Paint) | ~2,1 s | ~0,2 s |

Die Ladezeit bis zum ersten Bild der Oberfläche wird in `e2e/layout.spec.ts` gemessen. Der 3D-Teil ist danach bereit, sobald die Shader übersetzt sind: auf dem Testrechner ohne Grafikkarte (Software-WebGL) ~2,3 s, mit Grafikkarte deutlich schneller. Das JavaScript selbst braucht beim Start < 0,1 s (CPU-Profil).

Alle 14 Befunde sind umgesetzt (siehe `docs/ux-konzept.md`).

### Aufgaben der drei Personen (nachher)

Gezählt nach Ablauf im neuen Layout (Aktionen = Klicks + Tasteneingaben als Gruppe). Zeiten für Anfänger sind Schätzungen aus dem Durchspielen, keine Messung mit echten Personen.

| Aufgabe | vorher | nachher | was geholfen hat |
|---|---|---|---|
| Profi: Kiste 200×100×50, 4× M6, Verrundung, STEP | 19 Aktionen | 15 Aktionen | Aktionsleiste (Verrunden/Bohrung direkt an der Auswahl), Palette |
| Anfänger: erste Kiste mit Bohrung | ~3–4 min, 2 Fehlversuche | ~1,5 min (Startkarte „Bauteil“ → Rechteck, kurze Hinweise mit Tasten, Bohrung in der Aktionsleiste) | Startkarte, Hinweise ≤ 8 Wörter |
| Architekt: Haus mit Dach, Plan + Schnitt | 41 Aktionen | 33 Aktionen | Startkarte „Haus“ (Raum-Werkzeug), Aktionsleiste an der Wand (Tür, Fenster, Bodenplatte, Dach), „Plansatz“ als Chip |
| Maß in der Zeitleiste ändern | 4 | 3 | Pfeiltasten im Feld |
| Datei öffnen, Rückgängig, Teilen | 5 | 4 | „Zuletzt“ auf der Startkarte, Verlaufsliste |

### Weitere Prüfungen

- 20 visuelle Regressionstests (`e2e/visual.spec.ts`), 3D-Bild maskiert, Schriften mitgeliefert (gleiche Darstellung auf allen Rechnern).
- Neue Tests: `e2e/layout.spec.ts` (Topbar, Startkarte, Abschnitte, Panels, Einpassen, Achsenkreuz, Ladezeit), `e2e/interaction.spec.ts` (Aktionsleiste, Pfeiltasten, Verlaufsliste, Fragen in der Palette).

