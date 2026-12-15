# Dateiformat `.mindmap`

Implementierung: `crates/io/src/package.rs`, Migrationen: `crates/io/src/migrate.rs`.

## Aufbau

Ein Dokument ist ein ZIP-Archiv:

| Eintrag | Pflicht | Inhalt |
|---|---|---|
| `document.json` | ja | Umschlag mit Formatversion und Dokument (Deflate-komprimiert) |
| `assets/<sha256>.<ext>` | nein | Medien. Name = SHA-256 des Inhalts (64 Kleinbuchstaben-Hex) plus Endung aus `[a-z0-9]{0,10}`. Gleicher Inhalt liegt nur einmal vor. Unkomprimiert gespeichert. |
| `preview.png` | nein | Vorschaubild für Dateiauswahl und Startseite |
| `versions/<nnnn>.json` | nein | Frühere gespeicherte Stände für die Zeitmaschine: `{format_version, saved_at, document}`, `saved_at` als UTC-Zeitstempel (RFC 3339). Aufsteigend nummeriert, höchstens 30 (`MAX_VERSIONS`), die ältesten fallen weg. Ein Stand gleich dem letzten wird nicht doppelt abgelegt. Nicht lesbare Einträge werden beim Öffnen übersprungen, die Datei öffnet trotzdem. Medien früherer Stände werden nicht aufgehoben; ein wiederhergestellter Stand kann also auf ein inzwischen entferntes Bild zeigen (es fehlt dann sichtbar). |

Unbekannte Einträge werden beim Lesen ignoriert. Asset-Namen, die dem Muster nicht entsprechen (z. B. `../`), führen zum Abbruch.

## `document.json`

```json
{
  "format_version": 1,
  "document": {
    "title": "…",
    "sheets": [
      {
        "id": "uuid",
        "name": "…",
        "kind": "mindmap | bpmn | archimate",
        "roots": ["node-uuid", …],
        "nodes": { "node-uuid": {
          "id", "parent", "children", "text", "position": {"x","y"}, "collapsed",
          "task": null | { "status": "open|in_progress|blocked|done|cancelled",
                           "priority": 1-9 | null, "progress": 0-100 | null,
                           "start": "YYYY-MM-DD" | null, "due": "YYYY-MM-DD" | null,
                           "completed": "YYYY-MM-DD" | null,
                           "assignees": ["person-uuid", …] },
          "people": ["person-uuid", …],
          "owners": ["person-uuid", …],
          "table": null | { "header": true|false, "rows": [["Zelle", …], …] },
          "links": [ { "id", "title", "target": { "type": "url", "url" }
                                              | { "type": "node", "sheet", "node" }
                                              | { "type": "sheet", "sheet" } } ],
          "attachments": [ { "id", "kind": "image|audio|video|file", "asset": "<sha256>.<ext>",
                             "file_name", "mime_type", "size", "duration_ms", "width", "height" } ]
        } },
        "edges": { "edge-uuid": { "id", "source", "target", "label", "source_anchor", "target_anchor" } }
      }
    ],
    "people": { "person-uuid": { "id", "name", "email", "role", "color" } },
    "theme": "classic",
    "templates": { "<id>": { "id", "name", "style": Style } },
    "default_templates": { "<shape>": "<template id>" }
  }
}
```

Knoten haben zusätzlich `kind` (Notationstyp), `size` (feste Größe), `note_ref` (Name der Notizdatei im Notizordner), `study` (Lernstoff samt Unterthemen), `cards` (eigene Lernkarten), `reviews` (Wiederholungsstand je Karte), `pinned` (von Hand platziert; automatische Layouts lassen sie stehen), `properties` (benannte Werte eines Elements als Liste `{ name, value }`, Reihenfolge bleibt, Namen nicht leer; darf in älteren Dateien fehlen und gilt dann als leer, eine neue Formatversion war nicht nötig), `column_status` (Spalte eines Aufgaben-Boards: ein Aufgabenstatus oder `null`; darf in älteren Dateien fehlen und gilt dann als `null`, eine neue Formatversion war nicht nötig), `note` (Markdown) und `tags` (getrimmt, eindeutig, nicht leer). Blätter haben `frames` (`{ id: { id, title, members: [node ids], style } }`; gelöschte Mitglieder werden ignoriert).

Kanten haben `source_anchor`/`target_anchor`: `top`, `right`, `bottom`, `left`, `center` oder `null` (automatisch).

Blätter haben `layout` (`free`, `mindmap`, `radial`, `tree_right`, `tree_down`, `org_chart`, `fishbone`, `timeline`).

Zusätzlich tragen Knoten `spans` (formatierte Textteile), `template` (Schablonen-ID oder `null`) und `style` (Überschreibungen); Kanten `template` und `style`; Blätter `style` (Hintergrund, Raster).

### Stil

`Style` (`crates/core/src/style.rs`) ist ein flaches Objekt mit ausschließlich optionalen Eigenschaften: Form, Größe, Rahmen, Schatten, Leuchten, Füllung, Innenabstand, Symbol, Text, Linie und Pfeile, Raster. Nicht gesetzte Eigenschaften werden weggelassen. Farben: `#rrggbb`, `#rrggbbaa`, `branch` (Astfarbe) oder `branch:NN` (Astfarbe mit NN % Deckkraft). Füllungen: `none`, `solid`, `linear`, `radial`, `pattern`, `image`.

Kaskade beim Zeichnen (`crates/core/src/resolve.rs`):
- Thema: Grundwerte → Farbschema-Rolle (zentral, Hauptast, Unterthema, frei) → Standardschablone der Form (nur ohne eigene Schablone) → Schablone → Überschreibung.
- Kante: Grundwerte → Farbschema „Verbindung“ → Schablone → Überschreibung.
- Blatt: Grundwerte → Farbschema „Blatt“ → Überschreibung.

Eingebaute Schablonen haben IDs `builtin:<form>:<filled|outline|soft>` und stehen nicht in der Datei.

### Formatierte Textteile

`spans` ist eine sortierte, überlappungsfreie Liste `{ start, end, style }`. Positionen zählen Unicode-Zeichen (nicht Bytes, nicht UTF-16). Benachbarte Teile mit gleichem Stil sind zusammengefasst, leere entfallen. Textänderungen verschieben die Teile mit.

Warum JSON und nicht XML: siehe `docs/DECISIONS.md`. XML wird nur für Austauschformate (BPMN, ArchiMate, FreeMind, OPML) verwendet.

Die verbindliche Struktur sind die Rust-Typen in `crates/core/src/model.rs` (TypeScript-Abbild in `ui/src/generated/`).

Invarianten (geprüft beim Laden durch `validate_document`):
- mindestens ein Blatt, Blatt-IDs eindeutig;
- jeder Knoten ist genau einmal von `roots` aus über `children` erreichbar, `parent` passt dazu;
- Kanten verbinden zwei verschiedene, existierende Knoten desselben Blatts; Schlüssel = `id`.
- Positionen sind endlich (die Fläche ist unbegrenzt, NaN/∞ sind ungültig).
- Personenverweise in `people`, `owners` und `assignees` zeigen auf existierende Personen, ohne Doppelte. `owners` (Verantwortliche des Themas und seines Zweigs) darf in älteren Dateien fehlen und gilt dann als leer; eine neue Formatversion war dafür nicht nötig.
- Tabellen (`table`, darf in älteren Dateien fehlen): 1 bis 100 Zeilen, 1 bis 20 Spalten, alle Zeilen gleich lang, Zellen reiner Text bis 2000 Zeichen.
- `completed` (Tag des Abschlusses) darf in älteren Dateien fehlen und ist ein gültiges Kalenderdatum.
- Aufgaben: Priorität 1–9, Fortschritt ≤ 100, gültige Kalenderdaten, Start nicht nach Fälligkeit.
- Link- und Anhang-IDs sind je Knoten eindeutig. Links auf Knoten/Blätter dürfen ins Leere zeigen.
- Stile sind gültig (Farbsyntax, Wertebereiche), Schablonen-IDs existieren, `theme` ist bekannt, `spans` sind in Normalform.
- Ein Anhang, dessen Asset fehlt, macht die Datei nicht unlesbar; `Package::missing_assets` meldet ihn.

Eltern-Kind-Beziehungen stehen nur im Baum, nicht in `edges`. `edges` enthält Querverbindungen und Diagrammverbindungen.

Zahlen werden bitgenau gespeichert (serde_json mit `float_roundtrip`).

## Versionen und Migration

| Version | Änderung |
|---|---|
| 1 | Erste Fassung (inkl. Stilen, Schablonen, Textformatierung; vor der ersten Veröffentlichung erweitert) |

Beim Öffnen wird eine ältere Version schrittweise auf die aktuelle gehoben. Eine neuere Version wird mit einer verständlichen Meldung abgelehnt, statt Daten zu verlieren. Vorgehen für eine neue Version: siehe Kopfkommentar in `migrate.rs`.

## Speichern

Es wird in `.<name>.tmp-<pid>` im selben Verzeichnis geschrieben, auf die Platte synchronisiert und dann per `rename` an die Zielstelle verschoben. Bei einem Fehler bleibt die vorherige Datei unverändert, und die temporäre Datei wird entfernt.

## Projektordner und Projektdatei

Neben der einzelnen `.mindmap`-Datei gibt es zwei Formen, die mehrere Maps und Notizen zusammenhalten.

**Projektordner.** Ein gewöhnlicher Ordner. Er wird zum Projekt durch die Datei `.darulee/project.json`:

```json
{ "version": 1, "name": "Kundenprojekt" }
```

Alles Weitere ergibt sich aus dem Inhalt des Ordners und wird nicht in der Datei geführt: Maps sind alle `.mindmap`-Dateien (auch in Unterordnern), Notizen alle `.md`-Dateien. Der Projektordner ist zugleich der Notizordner. Versteckte Ordner (Name beginnt mit `.`) und `node_modules` gehören nicht zum Projekt; `.darulee` ist die Ausnahme. Wer den Ordner mit Obsidian öffnet, sieht dieselben Notizen.

**Projektdatei** (`.mindproject`). Ein ZIP-Archiv mit dem Inhalt des Projektordners in derselben Struktur, einschließlich `.darulee/project.json`. Andere Projektdateien im Ordner werden nicht mit eingepackt, Verknüpfungen (Symlinks) auch nicht. Die App arbeitet nie in der Projektdatei: Beim Öffnen wird sie in einen leeren Ordner entpackt, der danach der Projektordner ist. Geprüft wird vor dem Schreiben, dass das Archiv eine `project.json` enthält, dass kein Pfad den Zielordner verlässt und dass Zahl und Größe der Einträge die Grenzen einhalten (50 000 Einträge, 8 GB entpackt).

Geschrieben wird wie bei Dokumenten erst in eine temporäre Datei, die dann umbenannt wird.


## Freihandstriche

Blätter haben `strokes`: eine Liste in Zeichenreihenfolge (spätere liegen oben). Das Feld darf in älteren Dateien fehlen und gilt dann als leer; eine neue Formatversion war dafür nicht nötig. Ältere Programmversionen ignorieren das Feld und verlieren die Striche beim Speichern.

```json
{ "id": "…", "tool": "pen", "color": "#1a3a8f", "width": 3.5, "opacity": 1.0,
  "origin": { "x": 120.5, "y": -40.0 },
  "points": [0, 0, 0.45, 6.2, 1.1, 0.6, 12.9, 3.4, 0.8] }
```

- `tool`: `pencil`, `crayon`, `pen` (Füller), `fineliner`, `airbrush`, `brush`, `marker`. Das Werkzeug bestimmt, wie der Strich auf Druck reagiert und wie er gezeichnet wird; die Kontur selbst wird nicht gespeichert, sondern beim Zeichnen berechnet.
- `color`: konkrete Farbe (`#rrggbb` oder `#rrggbbaa`), `width` über 0 bis 500, `opacity` 0 bis 1.
- `nib` (optional, Standard `null`): Spitze `{ "angle": 0–180, "roundness": 0.05–1 }`. Eine ovale oder flache Spitze macht den Strich je nach Richtung breit oder fein; `null` ist die runde Spitze des Werkzeugs.
- `points`: flache Dreiergruppen `dx, dy, Druck`, Versatz zu `origin` in Blatteinheiten, Druck 0 bis 1. Mindestens ein Punkt, höchstens 20 000. Verschieben ändert nur `origin`.

## Handschrift am Thema und Seiten

Jedes Thema hat `ink` (Liste von Strichen wie oben, Standard leer) und `page` (Standard `null`). Beide Felder dürfen in älteren Dateien fehlen; eine neue Formatversion war nicht nötig.

- `ink`: Striche, deren `origin` relativ zum Mittelpunkt des Themas (`position`) liegt; so wandert die Schrift mit dem Thema. `layer` ist immer `null`. Höchstens 5 000 Striche je Thema, Kennungen innerhalb des Themas eindeutig.
- `note_ink`: die handschriftliche Notiz des Themas (Liste von Strichen, Standard leer), in Koordinaten eines Notizblocks von 600 Einheiten Breite; sie wird nicht auf der Fläche gezeichnet.
- `page`: `{ "lines": "ruled" | "squared" | "dotted" | "blank", "spacing": 32 }`. Ein Thema mit `page` ist eine Seite zum Schreiben (feste Größe, A4 hoch = 595 × 842 Einheiten beim Einfügen). `spacing` ist der Linien- bzw. Kästchenabstand, 4 bis 200.

## Ebenen

Blätter haben `layers`: die Ebenen von unten nach oben. Fehlt das Feld oder ist es leer, hat das Blatt die zwei Ebenen, mit denen jedes Blatt beginnt: den Inhalt unten und eine Zeichenebene darüber. Gespeichert wird die Liste erst, wenn der Nutzer sie ändert. Eine neue Formatversion war dafür nicht nötig.

```json
{ "id": "…", "name": "Skizze", "visible": true, "locked": false, "opacity": 0.6, "content": false }
```

- Genau eine Ebene hat `content: true`; sie trägt Themen, Linien und Rahmen. Alle anderen tragen Striche.
- `opacity` 0 bis 1 gilt für die Ebene als Ganzes. Namen sind getrimmt, nicht leer, höchstens 80 Zeichen. Höchstens 64 Ebenen.
- Striche haben `layer` (Ebenen-Id oder `null`). `null` oder eine Ebene, die es nicht mehr gibt, steht für die unterste Zeichenebene.

Striche haben außerdem `cut_ends: [Anfang, Ende]`: dieses Ende hat der Radierer geschnitten und es endet stumpf statt in der Spitze des Werkzeugs. Fehlt das Feld, gilt `[false, false]`.

## Handschriftliche Notiz als Datei im Notizordner

Neben der Markdown-Notiz `Name.md` liegt `Name.ink.svg`. Die Notiz bindet das Bild mit `![[Name.ink.svg]]` ein (Obsidian zeigt es an). Das SVG ist ein gewöhnliches Bild (Breite 600, Höhe wächst mit der Schrift, weißer Grund, ein `<path>` je Strich) und trägt die Striche zum Weiterbearbeiten in `<metadata id="darulee-ink">` als JSON `{ "version": 1, "width": 600, "strokes": [...] }` (Striche wie oben, XML-maskiert). Ein Bild ohne diese Daten wird als leere Handschrift gelesen. Eingebettete Dateien (`![[x.png]]`, `![[x.ink.svg]]`) zählen nicht als Verweise auf Notizen; eine eingebettete Notiz ohne Endung schon.

## Aufgaben: Projekt und Thema (2026-12-15)

Eine Aufgabe (`task`) hat zusätzlich `project` und `subject`: freie Namen, getrimmt, einzeilig, leer für „keins“. Beide dürfen in älteren Dateien fehlen und gelten dann als leer; eine neue Formatversion war nicht nötig.

## Aufgaben in Notizen (2026-12-15)

Aufgaben in Notizen stehen nicht im Dokument, sondern als Checkbox-Zeile in der Markdown-Datei des Notizordners:

```text
- [ ] Angebot einholen @Anna @[Ben Kurz] #einkauf !2 +[Haus am See] ~Finanzen 🛫 2026-12-10 📅 2026-12-18 ✅ 2026-12-19
```

| Teil | Bedeutung |
|---|---|
| `[ ]` `[/]` `[!]` `[x]` `[-]` | Status: offen, in Arbeit, blockiert, erledigt, abgebrochen |
| `@Name`, `@[Vor Nachname]` | verantwortliche Person (Name, kein Verweis ins Personenverzeichnis) |
| `#wort` | Schlagwort |
| `!1` bis `!9` | Priorität |
| `+Name`, `+[Name mit Leerzeichen]` | Projekt |
| `~Name`, `~[Name mit Leerzeichen]` | Thema |
| `🛫`, `📅`, `✅` + `JJJJ-MM-TT` | Beginn, Fälligkeit, erledigt am (wie im Obsidian-Tasks-Plugin) |

**Unteraufgaben:** Eine Checkbox-Zeile, die tiefer eingerückt unter einer anderen Checkbox-Zeile derselben Liste steht, ist deren Unteraufgabe (ein Tabulator zählt als vier Leerzeichen). Zeilen ohne Checkbox dazwischen ändern daran nichts; Text am Zeilenanfang beendet die Liste. Eine neue Unteraufgabe wird hinter die tieferen Zeilen der Aufgabe geschrieben, so eingerückt wie die erste vorhandene, sonst zwei Leerzeichen tiefer.

Ein Name beginnt mit einem Buchstaben, damit „+49“ oder ein einzelnes Zeichen Text bleiben. Zeilen in Code-Blöcken sind keine Aufgaben. Beim Zurückschreiben bleiben Einrückung und Aufzählungszeichen; die Marken stehen in fester Reihenfolge hinter dem Text.
