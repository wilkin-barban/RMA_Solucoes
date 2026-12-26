#!/usr/bin/env python3
"""verify-restore.py — verifica un conjunto de respaldo de RMA ya extraído.

Uso:  python3 verify-restore.py <dir-del-conjunto>

El conjunto es el directorio que produce backup-snapshot.cjs (con
manifiesto.json, data/rma.db y data/photos/**). Comprueba:
  · SHA-256 e integridad de la base (integrity_check) y 0 violaciones FK;
  · conteos por tabla idénticos a los del manifiesto;
  · cada foto del manifiesto existe, su SHA-256 coincide y su contenido
    abre como imagen (cabecera JPEG/PNG/WebP/GIF reconocible);
  · ninguna referencia stored_path de la base queda sin archivo.
Imprime un resumen y sale con código != 0 si algo no cuadra.
No modifica nada: la base se abre en modo solo lectura.
"""
import hashlib
import json
import sqlite3
import sys
from pathlib import Path


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def es_imagen(path: Path) -> bool:
    with path.open("rb") as fh:
        head = fh.read(16)
    return (
        head.startswith(b"\xff\xd8\xff")                      # JPEG
        or head.startswith(b"\x89PNG\r\n\x1a\n")              # PNG
        or head.startswith(b"GIF8")                          # GIF
        or (head.startswith(b"RIFF") and head[8:12] == b"WEBP")  # WebP
    )


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    root = Path(sys.argv[1]).resolve()
    fallos = []

    manifiesto = json.loads((root / "manifiesto.json").read_text(encoding="utf-8"))
    db_path = root / manifiesto["database"]["archivo"]

    # --- base de datos -------------------------------------------------
    if sha256(db_path) != manifiesto["database"]["sha256"]:
        fallos.append("la base no coincide con el SHA-256 del manifiesto")
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    integridad = con.execute("PRAGMA integrity_check").fetchone()[0]
    if integridad != "ok":
        fallos.append(f"integrity_check = {integridad}")
    fk = con.execute("PRAGMA foreign_key_check").fetchall()
    if fk:
        fallos.append(f"foreign_key_check: {len(fk)} violaciones")
    tablas = [r[0] for r in con.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
    conteos = {t: con.execute(f'SELECT count(*) FROM "{t}"').fetchone()[0] for t in tablas}
    esperados = manifiesto["database"]["conteos"]
    if conteos != esperados:
        dif = {t: (esperados.get(t), conteos.get(t))
               for t in set(esperados) | set(conteos) if esperados.get(t) != conteos.get(t)}
        fallos.append(f"conteos distintos del manifiesto: {dif}")

    # referencias stored_path -> archivo
    refs = []
    for t in tablas:
        cols = [c[1] for c in con.execute(f'PRAGMA table_info("{t}")')]
        if "stored_path" in cols:
            refs += [r[0] for r in con.execute(f'SELECT stored_path FROM "{t}"') if r[0]]
    con.close()

    def rel(p: str) -> str:
        i = p.find("/photos/")
        return p[i + len("/photos/"):] if i >= 0 else Path(p).name

    faltan = [p for p in refs if not (root / "data" / "photos" / rel(p)).exists()]
    if faltan:
        fallos.append(f"{len(faltan)} referencia(s) sin archivo")

    # --- fotos ----------------------------------------------------------
    fotos_ok = 0
    for foto in manifiesto["photos"]:
        f = root / foto["path"]
        if not f.exists():
            fallos.append(f"foto ausente: {foto['path']}")
        elif sha256(f) != foto["sha256"]:
            fallos.append(f"foto con SHA-256 distinto: {foto['path']}")
        elif not es_imagen(f):
            fallos.append(f"foto que no abre como imagen: {foto['path']}")
        else:
            fotos_ok += 1

    # --- resumen ---------------------------------------------------------
    print(f"conjunto:        {root}")
    print(f"creado:          {manifiesto['created_at']}  (modo {manifiesto.get('mode', '—')})")
    print(f"base:            integridad {integridad} · FK {len(fk)} · user_version "
          f"{manifiesto['database']['user_version']}")
    print(f"tablas:          {len(tablas)} · filas totales {sum(conteos.values())}")
    print(f"fotos:           {fotos_ok}/{len(manifiesto['photos'])} verificadas (sha256 + imagen)")
    print(f"referencias:     {len(refs)} · sin archivo {len(faltan)}")
    if fallos:
        print("RESULTADO: FALLO")
        for f in fallos:
            print(f"  - {f}")
        return 1
    print("RESULTADO: OK — el conjunto es restaurable")
    return 0


if __name__ == "__main__":
    sys.exit(main())
