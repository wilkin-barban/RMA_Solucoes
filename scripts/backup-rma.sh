#!/usr/bin/env bash
# backup-rma.sh — respaldo automático de RMA Soluções (Central Noturna).
#
# Cada corrida:
#   1. crea un snapshot consistente de la base + fotos con
#      backup-snapshot.cjs (contenedor efímero de la imagen de la API,
#      volumen en solo lectura, API en línea);
#   2. empaqueta el conjunto y lo cifra con GPG (clave pública dedicada;
#      la VPS no guarda la clave privada y no puede descifrar);
#   3. guarda la copia cifrada en local y la envía offsite a la PC Ubuntu
#      de Wilkin por SSH (enlace ya autorizado);
#   4. aplica la retención en ambos destinos;
#   5. deja el resultado en ESTADO.txt dentro del directorio de respaldos
#      (OK o FALLO con el paso), para que un fallo sea visible sin abrir
#      el log.
#
# Retención (por destino): se conserva todo conjunto de ≤7 días y, entre
# los de 8–35 días, el más reciente de cada semana ISO (≈7 diarios +
# 4 semanales). El conjunto más nuevo nunca se borra.
#
# Instalación y claves: ver odd/tasks/central-noturna-data-cleanups-backups.md
# Programación: cron diario de wilkin (03:37 -03).
set -uo pipefail

HOME_DIR="${HOME:?}"
STATE_DIR="${RMA_BACKUP_STATE:-$HOME_DIR/.local/share/rma-backup}"
LIB_DIR="${RMA_BACKUP_LIB:-$STATE_DIR}"
DEST_LOCAL="${RMA_BACKUP_DIR:-$HOME_DIR/archivo-seguro/rma-backups-auto}"
OFFSITE_HOST="${RMA_OFFSITE_HOST:-ubuntu}"
OFFSITE_DIR="${RMA_OFFSITE_DIR:-archivo-seguro/rma-backups-auto}"
API_IMAGE="${RMA_API_IMAGE:-rma_solucoes-api}"
DATA_VOLUME="${RMA_DATA_VOLUME:-rma_solucoes_rma-data}"
export GNUPGHOME="$STATE_DIR/gnupg"

ESTADO="$DEST_LOCAL/ESTADO.txt"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
SET="rma-$TS"
STAGE=""
PASO="inicio"

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

escribir_estado() { # $1=OK|FALLO $2=detalle
  local tmp="$ESTADO.tmp"
  {
    printf 'ultima_corrida: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    printf 'resultado: %s\n' "$1"
    printf 'conjunto: %s\n' "${SET:-—}"
    printf 'detalle: %s\n' "$2"
  } > "$tmp" && mv "$tmp" "$ESTADO"
}

fallo() { # $1=código
  log "FALLO en paso «$PASO» (código $1)"
  escribir_estado "FALLO" "paso=$PASO codigo=$1 (ver backup.log)"
  [ -n "$STAGE" ] && rm -rf "$STAGE"
  exit "$1"
}
trap 'fallo $?' ERR

mkdir -p "$STATE_DIR" "$DEST_LOCAL"
chmod 700 "$STATE_DIR" "$DEST_LOCAL" 2>/dev/null || true

# Una sola corrida a la vez.
exec 9>"$STATE_DIR/run.lock"
flock -n 9 || { log "ya hay una corrida en curso; salgo"; exit 0; }

RECIPIENT="$(tr -d '[:space:]' < "$STATE_DIR/recipient.fpr")"
[ -n "$RECIPIENT" ] || { PASO="configuración"; false; }

STAGE="$(mktemp -d "$STATE_DIR/stage.XXXXXX")"
mkdir -p "$STAGE/set"

PASO="snapshot"
log "snapshot del volumen $DATA_VOLUME (API en línea)"
# El contenedor efímero corre como root (uid 0): es el mecanismo probado de
# los respaldos manuales — la API corre como `node` (uid 1000) y wilkin es
# 1001, así que ningún uid fijo sirve para leer el volumen y escribir el
# staging a la vez —. Al terminar, otro contenedor efímero devuelve la
# propiedad del conjunto a wilkin antes de empaquetar.
docker run --rm --user 0:0 \
  -v "$DATA_VOLUME":/src:ro \
  -v "$STAGE/set":/dst \
  -v "$LIB_DIR/backup-snapshot.cjs":/opt/backup-snapshot.cjs:ro \
  "$API_IMAGE" node /opt/backup-snapshot.cjs
docker run --rm --user 0:0 \
  -v "$STAGE":/stage \
  "$API_IMAGE" chown -R "$(id -u):$(id -g)" /stage

PASO="cifrado"
log "empaquetado y cifrado GPG → $SET.tar.gpg"
TAR_GPG="$DEST_LOCAL/$SET.tar.gpg"
tar -C "$STAGE" -cf - set | gpg --batch --yes --trust-model always \
  --encrypt --recipient "$RECIPIENT" --output "$TAR_GPG.tmp"
mv "$TAR_GPG.tmp" "$TAR_GPG"
chmod 600 "$TAR_GPG"
BYTES="$(stat -c%s "$TAR_GPG")"
SHA="$(sha256sum "$TAR_GPG" | cut -c1-16)"
log "local ok: $BYTES bytes · sha256 $SHA…"

PASO="offsite"
ssh -o BatchMode=yes "$OFFSITE_HOST" "mkdir -p '$OFFSITE_DIR' && chmod 700 '$OFFSITE_DIR'"
scp -o BatchMode=yes "$TAR_GPG" "$OFFSITE_HOST:$OFFSITE_DIR/$SET.tar.gpg"
REMOTE_BYTES="$(ssh -o BatchMode=yes "$OFFSITE_HOST" "stat -c%s '$OFFSITE_DIR/$SET.tar.gpg'")"
[ "$REMOTE_BYTES" = "$BYTES" ] || { log "tamaño remoto $REMOTE_BYTES != local $BYTES"; false; }
log "offsite ok en $OFFSITE_HOST:$OFFSITE_DIR ($REMOTE_BYTES bytes)"

# Retención: decide qué nombres sobran según la política (≤7 días todo;
# 8–35 días, el más reciente por semana ISO; el más nuevo jamás).
sobran() { # $1...=nombres (orden indiferente)
  local now; now="$(date -u +%s)"
  local -a names=("$@")
  local sorted; sorted="$(printf '%s\n' "${names[@]}" | sort -r)"
  local -A week_seen=()
  local first=1 name ts epoch age wk
  for name in $sorted; do
    [[ "$name" =~ ^rma-[0-9]{8}T[0-9]{6}Z\.tar\.gpg$ ]] || continue
    if [ $first -eq 1 ]; then first=0; continue; fi  # el más nuevo se queda
    ts="${name#rma-}"; ts="${ts%.tar.gpg}"
    epoch="$(date -u -d "${ts:0:4}-${ts:4:2}-${ts:6:2} ${ts:9:2}:${ts:11:2}:${ts:13:2} UTC" +%s)" || continue
    age=$(( (now - epoch) / 86400 ))
    if [ "$age" -le 7 ]; then continue; fi
    if [ "$age" -le 35 ]; then
      wk="$(date -u -d "@$epoch" +%G-W%V)"
      if [ -z "${week_seen[$wk]:-}" ]; then week_seen[$wk]=1; continue; fi
    fi
    printf '%s\n' "$name"
  done
}

PASO="retención local"
mapfile -t LOCAL_NAMES < <(ls "$DEST_LOCAL" | grep -E '^rma-[0-9TZ]+\.tar\.gpg$' || true)
if [ "${#LOCAL_NAMES[@]}" -gt 0 ]; then
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    log "retención: borro local $name"
    rm -f -- "$DEST_LOCAL/$name"
  done < <(sobran "${LOCAL_NAMES[@]}")
fi

PASO="retención offsite"
mapfile -t REMOTE_NAMES < <(ssh -o BatchMode=yes "$OFFSITE_HOST" "ls '$OFFSITE_DIR'" | grep -E '^rma-[0-9TZ]+\.tar\.gpg$' || true)
if [ "${#REMOTE_NAMES[@]}" -gt 0 ]; then
  while IFS= read -r name; do
    [ -n "$name" ] || continue
    log "retención: borro offsite $name"
    # -n: sin esto, ssh consume el resto de la lista que lee el bucle.
    ssh -n -o BatchMode=yes "$OFFSITE_HOST" "rm -f -- '$OFFSITE_DIR/$name'"
  done < <(sobran "${REMOTE_NAMES[@]}")
fi

rm -rf "$STAGE"; STAGE=""
escribir_estado "OK" "$SET.tar.gpg · $BYTES bytes · sha256 $SHA… · local y offsite verificados"
log "OK $SET.tar.gpg ($BYTES bytes) — local y offsite"
trap - ERR
exit 0
