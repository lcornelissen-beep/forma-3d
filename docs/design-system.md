# Design-System

Quelle der Wahrheit im Code: `src/styles/tokens.css`. Keine Farben, Abstände oder Radien direkt in Komponenten.

## Prinzipien

- **Das Modell ist der Star.** Die UI schwebt über dem Viewport (halbtransparente Flächen mit Blur), ist ruhig und erscheint nur, wenn sie gebraucht wird (z. B. Eigenschaften nur bei Auswahl).
- **Eine Akzentfarbe** (Blau) für Aktiv, Auswahl und Fokus. Warnfarbe (Amber) für Einrasten und Hinweise, Rot nur für Fehler.
- **Kontext vor Menüs.** Hinweiszeile unten links erklärt immer den nächsten Schritt.

## Tokens

| Gruppe | Werte |
|---|---|
| Abstände | 4 · 8 · 12 · 16 · 24 · 32 px (8-px-Raster mit Halbschritt) |
| Radien | 6 (Felder, Buttons) · 10 (Werkzeuge) · 14 px (Panels, Dialoge) |
| Schrift | Inter / System-UI; Mono: JetBrains Mono / SF Mono für Zahlen und Maße |
| Schriftgrößen | 11 · 12 · 13 (Basis) · 15 · 18 px |
| Bewegung | 120 ms (Hover) · 180 ms (Panels), Easing `cubic-bezier(0.2, 0.8, 0.2, 1)`; respektiert `prefers-reduced-motion` |
| Akzent | Text, Rahmen, Fokus: Dunkel `#4f8cff`, Hell `#2f6fed`. Gefüllte Flächen mit weißer Schrift: `--accent-fill` `#2563eb` (5,2 : 1), Hover `#1d4fd8` |
| Zustände | Auswahl: Akzent 18 % Deckkraft · Vorschau: Akzent gestrichelt · Fang/Hinweis: Amber `#ffb020` · Fehler: Rot `#e5484d` · Erfolg: Grün `#30a46c` |
| Raster | 8-px-Raster; Panels 288 px breit, Topbar 44 px hoch, Abstand zum Rand 12 px |
| Achsen | X `#e5484d` · Y `#30a46c` · Z `#3e9bff` |

## Komponenten

- **Werkzeugleiste** unten mittig, Icon + Label + Shortcut, Gruppen durch Trenner (Auswählen │ Zeichnen │ Formen │ Architektur). Aktiv = `--accent-fill`. Knöpfe ≥ 40 px.
- **Topbar** über die volle Breite in drei Gruppen: links Marke, Projektname, Öffnen, Speichern, Teilen, Zeichnung, Rückgängig/Wiederherstellen; Mitte Befehlssuche (Strg+K); rechts Standardansichten (Segment), Alles zeigen, Schnitt, Sonne, Zebra, Foto, Einheit, Theme, Panels ausblenden, KI-Assistent, Hilfe. Rechenstatus als Pille darunter.
- **Achsenkreuz** unten links: X rot, Y grün (oben), Z blau; Klick auf ein Achsenende = Ansicht.
- **Zeitleiste** links: Schritte mit Icon, Name, Kurzwert; Fehler mit Warnsymbol und Klartext. Darunter **einklappbare Abschnitte** (Pfeil, Titel, Zähler, Aktionen rechts), Zustand gemerkt.
- **Eigenschaften** rechts: Label/Wert-Raster, Wert-Felder in Mono, akzeptieren Ausdrücke wie `1m + 20cm`; ungültige Eingaben rot mit Beispiel.
- **Maßbox** unten rechts: zeigt Live-Maße, Tippen überschreibt (SketchUp-Prinzip).
- **Befehlspalette**: zentriert, Suche über Titel und Synonyme, Pfeiltasten + Enter.
- **Tutorial-Karte**: unten mittig über der Werkzeugleiste, Fortschrittsbalken, erkennt erledigte Schritte automatisch.
- **Toast**: oben mittig, Info 2,8 s, Fehler 5 s.

## Barrierefreiheit

- Fokus-Ring über `:focus-visible` in Akzentfarbe
- Alle Aktionen per Tastatur erreichbar (Befehlspalette)
- Kontraste nach WCAG 2.2 AA in beiden Themes (beim Erweitern prüfen)
- Rollen: `status` für Hinweise, `alert` für Fehler, `dialog` für Palette und Hilfe

## Komponenten-Bibliothek

| Komponente | Klasse | Regeln |
|---|---|---|
| Knopf | `.btn`, `.btn.primary` | 32 px hoch; Primär nur einmal pro Dialog |
| Ikonen-Knopf | `.icon-btn` | 34 px (Topbar), 24 px in Listen; immer `aria-label` + Tooltip mit Kürzel |
| Chip | `.chip`, `.chip.on` | 28 px; Auswahlgruppe mit `role="group"`; bricht im Panel um |
| Segment | `.segmented` | feste kleine Wahl (Standardansichten) |
| Feld | `.field` | Raster 92 px Label / Wert; Mono für Zahlen |
| Zahlenfeld | `LengthField` | Einheit, Ausdrücke (`1m + 20cm`, `=breite/2`), Fehler rot mit Beispiel |
| Abschnitt | `PanelSection` | einklappbar, Zähler, Aktionen rechts, Zustand in `localStorage` |
| Kontrollkästchen | `.check` | Kästchen 18 px, Zeile ≥ 24 px |
| Popover | `.sun-pop` | an einem Ikonen-Knopf, schließt bei erneutem Klick |
| Dialog | `.dialog` | Esc schließt, Fokus im Dialog |
| Toast | `.toast` | Info 2,8 s, Fehler 5 s |
| Leerzustand | `.muted.small` | eine Zeile; Erklärung im Tooltip |
| Fortschritt | `.kernel-pending`, `.progress` | ab 1 s sichtbar |

## Ikonografie

24er-Raster, Linienstärke 1,7, runde Enden, `currentColor`. Jede Ikone hat Tooltip und – wo vorhanden – Tastenkürzel.

## Bewegung

120 ms Hover/Werkzeugwechsel, 180 ms Panels/Dialoge, 350 ms Kamerafahrten; Kurve `cubic-bezier(0.2, 0.8, 0.2, 1)`. `prefers-reduced-motion` schaltet alles ab.

## Texte

Begriffe nach `docs/glossar.md`. Hinweise höchstens 8 Wörter, Tasten als `kbd`.
