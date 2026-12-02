# Dateiformat `.mindmap`

Implementierung: `crates/io/src/package.rs`, Migrationen: `crates/io/src/migrate.rs`.

## Aufbau

Ein Dokument ist ein ZIP-Archiv:

| Eintrag | Pflicht | Inhalt |
|---|---|---|
| `document.json` | ja | Umschlag mit Formatversion und Dokument (Deflate-komprimiert) |
| `assets/<sha256>.<ext>` | nein | Medien. Name = SHA-256 des Inhalts (64 Kleinbuchstaben-Hex) plus Endung aus `[a-z0-9]{0,10}`. Gleicher Inhalt liegt nur einmal vor. Unkomprimiert gespeichert. |
| `preview.png` | nein | Vorschaubild für Dateiauswahl und Startseite |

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
        "nodes": { "node-uuid": { "id", "parent", "children", "text", "position": {"x","y"}, "collapsed" } },
        "edges": { "edge-uuid": { "id", "source", "target", "label" } }
      }
    ]
  }
}
```

Die verbindliche Struktur sind die Rust-Typen in `crates/core/src/model.rs` (TypeScript-Abbild in `ui/src/generated/`).

Invarianten (geprüft beim Laden durch `validate_document`):
- mindestens ein Blatt, Blatt-IDs eindeutig;
- jeder Knoten ist genau einmal von `roots` aus über `children` erreichbar, `parent` passt dazu;
- Kanten verbinden zwei verschiedene, existierende Knoten desselben Blatts; Schlüssel = `id`.

Eltern-Kind-Beziehungen stehen nur im Baum, nicht in `edges`. `edges` enthält Querverbindungen und Diagrammverbindungen.

Zahlen werden bitgenau gespeichert (serde_json mit `float_roundtrip`).

## Versionen und Migration

| Version | Änderung |
|---|---|
| 1 | Erste Fassung |

Beim Öffnen wird eine ältere Version schrittweise auf die aktuelle gehoben. Eine neuere Version wird mit einer verständlichen Meldung abgelehnt, statt Daten zu verlieren. Vorgehen für eine neue Version: siehe Kopfkommentar in `migrate.rs`.

## Speichern

Es wird in `.<name>.tmp-<pid>` im selben Verzeichnis geschrieben, auf die Platte synchronisiert und dann per `rename` an die Zielstelle verschoben. Bei einem Fehler bleibt die vorherige Datei unverändert, und die temporäre Datei wird entfernt.
