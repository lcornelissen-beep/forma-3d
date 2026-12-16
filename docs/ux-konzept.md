# UX-Konzept (Phase B)

Jede Entscheidung verweist auf einen Befund aus `docs/ux-audit.md` (#Nummer).

## Bildschirmaufbau

```
┌ Topbar (volle Breite, drei Gruppen) ─────────────────────────────────────────────────────────┐
│ ◆ FORMA  Name │ Öffnen Speichern Teilen Zeichnung │ ↶ ↷ │   [ 🔍 Befehle  Strg K ]   │ Oben Vorne Rechts Iso │ ⤢ Schnitt Sonne Zebra Foto │ mm ☾ ▥ ✦ ? │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
                                   (Berechne … erscheint als Pille unter der Suche)
┌ Zeitleiste ───────┐                                                        ┌ Eigenschaften ───┐
│ Schritte …        │                                                        │ nur bei Auswahl  │
│ ▸ Geschosse  2  + │                     Modell                             │ häufigste oben   │
│ ▸ Roiguard   2  🔗 │                                                        │ Chips brechen um │
│ ▸ Ansichten  0  + │                                                        └──────────────────┘
│ ▸ Bauteile   1  + │
│ ▸ Variablen  0  + │
│ ▸ Ebenen     1  + │
└───────────────────┘          Hinweis: nächster Schritt in ≤ 8 Wörtern
 (Y)                ┌──────────────────────────────────────────────────────┐
(Z)•(X)  Achsen     │ Modellieren │ ↖ │ Linie Bogen Spline Rechteck Kreis │ Push/Pull Versetzen Trimmen Bohrung │ Wand Raum Tür Fenster Treppe │
                    └──────────────────────────────────────────────────────┘          Maßbox (beim Zeichnen)
```

| Entscheidung | Grund |
|---|---|
| Topbar über die volle Breite, Gruppen links (Datei, Verlauf), Mitte (Suche), rechts (Ansicht, Darstellung, Einstellungen, Hilfe) | #1, #8: Ansichtsleiste lag bei 1280 px über Hilfe und Assistent. Eine Leiste mit festen Gruppen kann nicht mehr überlappen. |
| Standardansichten als Segment-Steuerung in der Topbar; zusätzlich klickbares **Achsenkreuz** unten links (X, Y, Z und Gegenrichtungen) | Ein ViewCube oben rechts hätte mit dem Eigenschaften-Panel kollidiert. Das Achsenkreuz zeigt jederzeit die Drehung und führt mit einem Klick in die Ansicht. |
| „Berechne …“ als Pille unter der Topbar statt in der Leiste | Auf dem Tablet schob der Text die Hilfe aus dem Bildschirm (gemessen). |
| Linkes Panel: Zeitleiste immer offen; alle anderen Bereiche einklappbar mit Zähler, Zustand gemerkt; ein neuer Eintrag (+) öffnet den Bereich | #4: überladen, unten abgeschnitten. Anfänger sehen nur die Zeitleiste, Profis öffnen, was sie brauchen. |
| Geschoss-Import/-Export als Chip-Zeile im Bereich statt fünf Mini-Knöpfen im Titel | Titel und Knöpfe überlappten; Chips mit Text sind verständlich („PDF-Plan“, „IFC laden“, „Grundriss“, „Plansatz“). |
| Panels ausblenden (Knopf ▥, Strg+.) | #12: das Modell bekommt den ganzen Bildschirm. |
| Werkzeugleiste in Gruppen mit Trennern: Auswählen │ Zeichnen │ Formen │ Architektur | #10: Erkennen statt Erinnern. |
| Gefüllte Akzentflächen in eigenem Token `--accent-fill` (#2563eb, 5,2 : 1 zu Weiß) | #2: Kontrast. Der helle Akzent bleibt für Text, Rahmen und Fokus. |
| Auswahlgruppen im Eigenschaften-Panel brechen um, nie horizontales Scrollen | #5 |
| Kontrollkästchen 18 px, Zeilen-Felder 26 px hoch, Abstände ≥ 6 px | #7 (WCAG 2.5.8) |
| Nach dem Laden (Autosave, Datei, Link) passt die Kamera das Modell ein, auch wenn der CAD-Kern Körper etwas später liefert; jede Mausaktion beendet das | #3 |
| Maß-Etiketten bleiben im sichtbaren Bereich und weichen einander aus | #9 |

## Interaktion

- **Kontext vor Menü**: Nach einer Auswahl erscheinen die passenden Aktionen dicht an der Auswahl (Aktionsleiste), Rechtsklick zeigt dieselben im Ring.
- **Zwei Geschwindigkeiten**: Anfänger klicken Chips und Knöpfe; Profis tippen (Maßbox, Strg+K, Einzeltasten). Jede Aktion hat beides.
- **Nichts geht verloren**: Alles Verschobene bleibt über die Befehlspalette und Tastenkürzel erreichbar.

## Zustände

| Zustand | Darstellung |
|---|---|
| Leer (Start) | Startkarte mit „Leeres Modell“, „Haus beginnen“, „Bauteil beginnen“, „Datei öffnen“, „Tutorial“ |
| Leerer Bereich im Panel | eingeklappt, Zähler 0, „+“; Erklärung im Tooltip |
| Rechnet | Pille unter der Topbar |
| Fehler | Zeitleiste: Warnsymbol + Klartext; Toast rot 5 s |
