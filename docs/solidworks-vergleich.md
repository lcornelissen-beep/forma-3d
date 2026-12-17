# FORMA gegen SolidWorks – Lückenanalyse (Stand 16.12.2026, Commit 97f43c6)

Kurz: FORMA deckt grob ein Viertel des mechanischen Umfangs von SolidWorks Premium ab, ist aber in Bedienung,
Architektur/BIM, Rendering und Teilen schon weiter. Von 43 Funktionsgruppen: 4 gleichauf oder vorn, 27 teilweise, 12 fehlen.

## Größte Lücken
1. Skizzieren auf jeder Ebene (Bezugsebenen/-achsen/-punkte) mit vollem Beziehungssatz zwischen allen Elementen
2. Robuster Konstruktionsbaum: Rückrollen, Umsortieren, Unterdrücken, stabile Flächenbezüge, Konfigurationen
3. Echte Baugruppen: dauerhafte Verknüpfungen, Unterbaugruppen, Instanzen, Kollision, Bewegung, Normteile
4. Fertigungsreife Zeichnungen: Einzelmaße, Toleranzen/Passungen, GD&T, Detail-/Ausbruchansichten, DWG/PDF
5. Fachmodule: Blech, Schweißkonstruktionen, Formenbau, FEM; Import STEP/IGES

## SolidWorks-Schwächen, die FORMA gezielt besser macht
Abstürze mit Datenverlust (sofortiges Sichern, Kern im Worker), Preis/Abo (Browser, Kern kostenlos), nur Windows
(jedes Gerät, Touch/Stift), langsame große Baugruppen (inkrementeller Neuaufbau, parallele Worker, Detailstufen),
Neuaufbaufehler (stabile Bezüge, Klartextfehler mit Ein-Klick-Lösung), Dateiversionen (offenes JSON, abwärtskompatibel),
Lernkurve (Fragen in der Suche, prüfende Tutorials), PDM/Zusammenarbeit (Link, Echtzeit, Versionen), Rendering als
Zusatzprogramm (Fotoansicht im Modell), keine Architektur (eigener Bereich mit IFC).

## Bauplan
| Phase | Inhalt | Fertig, wenn |
|---|---|---|
| 10 | Bezugsgeometrie, Skizzen auf jeder ebenen Fläche, Langloch/Polygon/Ellipse/Mittelpunkt-Rechteck/Konstruktionslinien, Beziehungen zwischen Elementen (deckungsgleich, tangential, konzentrisch, symmetrisch, Mittelpunkt, auf Kante), Winkel/Radius/Durchmesser, Spiegeln und Elemente übernehmen, Rückrollleiste/Umsortieren/Unterdrücken, stabile Bezüge, Messen mit Schwerpunkt/Trägheit, STEP-/IGES-Import | Flansch aus einem Einsteigerkurs voll bestimmt nachbaubar, Zulieferer-STEP öffnet |
| 11 | Austragen bis Fläche/Mittelebene/Formschräge/dünnwandig, Rotation um jede Achse, Loft mit Führungskurven, Sweep mit Verdrehung, variable Verrundung, Formschräge, Rippe, Kuppel, Gewinde, Muster entlang Kurve/Skizzenpunkte, Körper teilen, Flächen verschieben/löschen, Bohrungen ISO/ANSI, Ein-Klick-Fehlerlösungen | 10 typische Maschinenbauteile ohne Umweg |
| 12 | Dauerhafte Verknüpfungen inkl. Zahnrad/Schraube/Grenzen, Unterbaugruppen, Instanzen, externe Teile, Kollisionsprüfung, Bewegung durch Ziehen, Normteile DIN/ISO, Konfigurationen mit Tabelle | Getriebe mit 30 Teilen dreht und meldet Kollisionen |
| 13 | Modellmaße übernehmen, Einzelmaße, ISO 286, ISO 1101, ISO 1302, Detail-/Ausbruch-/Hilfsansicht, Positionsnummern, Revisionstabelle, DXF/DWG, Vektor-PDF, eigene Schriftfelder, Helix/3D-Skizze | Werkstatt fertigt ohne Rückfrage |
| 14 | Blech (Flansche, Laschen, Abwicklung mit K-Faktor als DXF), Schweißkonstruktionen (DIN-Profile, Eckbehandlung, Zuschnittsliste) | Blechgehäuse abgewickelt, Rahmen mit Zuschnittsliste |
| 15 | FEM lineare Statik (Netz, Kräfte, Lager, Spannung/Verformung, Sicherheitsfaktor), Eigenfrequenzen, GPU | Biegebalken trifft Lehrbuch auf 5 % — ✅ erreicht (Durchbiegung < 1 %, f1 0,3 %; GPU offen) |
| 16 | Begrenzungs-/Füllflächen, Trimmen, Verdicken, Krümmung; Formschrägen-Analyse, Kern/Kavität; 3MF, Druckvorbereitung, 2,5D-Fräsen | Spritzgussform für ein Gehäuse — ✅ erreicht (Form mit Kern/Kavität, Formschrägen-Analyse, 3MF, 2,5D-Fräsen; Trimmen/Füllflächen offen) |
| 17 | Echtzeit-Zusammenarbeit, Versionen/Freigabe, große Baugruppen (Detailstufen), MBD, Skript-API/Makros, Offline-App | 2 Personen gleichzeitig an 1.000 Teilen — ✅ teilweise erreicht (Versionen/Freigabe, Makros, Offline-App, Kopien instanziert; Echtzeit-Zusammenarbeit braucht einen Server und ist offen, solange FORMA nur für Leonard ist) |

Quellen: solidworks.com „What's New in SOLIDWORKS Design 2027“, Capterra (4,6/5, 767 Bewertungen), G2 (4,5/5, 720 Bewertungen).
Ausführliche Fassung mit Tabelle aller 43 Funktionsgruppen: Claude-Dokument „FORMA gegen SolidWorks: Lückenanalyse und Plan“.
