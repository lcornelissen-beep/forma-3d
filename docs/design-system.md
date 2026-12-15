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
| Akzent | Dunkel `#4f8cff`, Hell `#2f6fed` |
| Achsen | X `#e5484d` · Y `#30a46c` · Z `#3e9bff` |

## Komponenten

- **Werkzeugleiste** unten mittig, Icon + Label + Shortcut. Aktiv = Akzent-Hintergrund.
- **Topbar** oben mittig: Marke, Projektname (direkt editierbar), Öffnen, Speichern, Rückgängig, Wiederherstellen, Befehlssuche (Strg+K), Einheit, Theme, Hilfe.
- **Ansichts-Buttons** oben rechts: Oben, Vorne, Rechts, Iso, Alles zeigen.
- **Zeitleiste** links: Schritte mit Icon, Name, Kurzwert; Fehler mit Warnsymbol und Klartext.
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
