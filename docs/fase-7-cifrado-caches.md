# Fase 7 — Cifrado en reposo de las cachés de clientes y fechamentos (Android)

**Estado:** diseño aprobado por Wilkin el 26/12/2026 como fase propia; lanzada el
29/12/2026. Rama: `feat/fase7-cifrado-caches` desde main `03ff7db`.
**Alcance cerrado (no se reabre en esta fase):** cifrar en reposo solo las
cachés de **clientes** y **fechamentos** de la app Android. La **cola de fotos
queda fuera por diseño** y no se toca. Nada cambia para el operario.

---

## 1. Inventario: cómo se almacenan hoy las cachés

La app no usa Room ni ficheros sueltos para estas cachés: usa
**Preferences DataStore**, un almacén por dominio, y guarda la respuesta del
servidor serializada en JSON como un string. Preferences DataStore **no
cifra**: el JSON queda en claro dentro del fichero
`files/datastore/<nombre>.preferences_pb`.

| Caché | DataStore (fichero) | Clase | Claves | Contenido en claro hoy |
|---|---|---|---|---|
| Clientes | `central_noturna_clients` | `DataStoreClientsCache` | `clients_snapshot`, `clients_snapshot_at` | JSON con la lista completa de clientes (nombre, CNPJ, …) |
| Fechamentos | `central_noturna_closings` | `DataStoreClosingsCache` | `closings_snapshot_<contrato+mes>`, `closings_snapshot_at_<…>` | Un JSON por contrato y mes, con los importes del fechamento |

Semántica vigente (decisión 2A, no cambia): la caché es de **solo lectura de
respaldo** — se lee únicamente cuando la red falla o el servidor responde
5xx; las escrituras siempre van al servidor. Si `load()` devuelve `null`, el
repositorio relanza el error de red (fallo honesto) y, en cuanto hay red,
guarda el snapshot fresco. Esta semántica es la que hace segura la estrategia
de migración del punto 4.

Otras cachés con el mismo patrón (dashboard, entries, history, trash,
holidays, parts, inbox) quedan **fuera del alcance aprobado** y no se tocan.

### Dónde vive la cola de fotos (y por qué queda fuera)

- Registros: DataStore propio `central_noturna_photo_queue`
  (`DataStorePhotoQueueStore`, clave `photo_queue`).
- Ficheros: `filesDir/photo_queue/<id>.jpg` (`LocalQueuedPhotoFiles`).

Son **originales únicos**: hasta que la foto sube al servidor, la única copia
está en el teléfono. Cifrarla con una clave que pudiera perderse la dejaría
huérfana e irrecuperable. Esta fase no modifica ni su almacén de registros ni
sus ficheros ni su lógica de subida; la limpieza de sesión de la Fase 2
(`SessionCleanup`) la sigue tratando exactamente igual.

### Precedente en la propia app

La sesión ya se guarda cifrada con este mismo patrón criptográfico:
`EncryptedSessionStore` (AES-GCM con clave del Android Keystore, sin
autenticación por uso, IV antepuesto y Base64 en un string de DataStore).
La Fase 7 aplica el mismo patrón a las dos cachés en alcance, con su propia
clave. `EncryptedSessionStore` **no se refactoriza** en esta fase: es código
auditado (recuperación de senha, PR #152) y tocarlo no aporta nada al
objetivo.

## 2. Mecanismo elegido

**Cifrado a nivel de valor** (el string JSON de cada snapshot), no del
fichero DataStore completo:

- Algoritmo: **AES-256-GCM** (`AES/GCM/NoPadding`, etiqueta de 128 bits, IV
  aleatorio de 12 bytes por operación, antepuesto al texto cifrado).
- Codificación: Base64 sin saltos, con **prefijo de versión `v1.`**. El
  prefijo distingue sin ambigüedad un blob cifrado de un valor legado en
  claro, y deja sitio a una futura v2.
- Componente nuevo `SnapshotCipher` (paquete `data/crypto`):
  - `AesGcmSnapshotCipher`: núcleo criptográfico; recibe el proveedor de
    clave como función, así es testeable en JVM con una clave local.
  - La clave de producción la crea y custodia el **Android Keystore**
    (alias propio `central-noturna-cache-key`, distinto del de sesión).
- `decrypt` devuelve `null` ante cualquier fallo: sin prefijo (legado en
  claro), clave incorrecta o ausente, blob corrupto o manipulado. Nunca
  lanza hacia la caché.

Por qué a nivel de valor y no SQLCipher ni fichero cifrado: no hay Room que
proteger (SQLCipher no aplica) y cifrar el fichero DataStore entero
obligaría a sustituir el motor de persistencia de dos almacenes que
funcionan, con riesgo para la limpieza de sesión. El valor es donde está el
dato sensible; las marcas de tiempo (`*_snapshot_at`) no son dato de negocio
y quedan como están.

### La clave: gestión y qué NO es

- Vive en el Android Keystore, ligada al dispositivo; nunca sale de él y
  nunca se escribe en disco en claro.
- **No exige biometría ni autenticación por uso.** Es cifrado en reposo
  *transparente*: con la sesión viva, la app lee y escribe la caché con
  normalidad. Es deliberadamente distinto de la clave de dispositivo de la
  recuperación de senha (`DeviceKeyManager`), que sí exige biometría por
  firma porque autoriza un reset; aquí no se autoriza nada, solo se protege
  el disco.
- Si la clave se pierde o se invalida (p. ej. se borra el Keystore), el
  efecto es acotado y seguro: los snapshots no descifran, `load()` devuelve
  `null` y la app resincroniza desde el servidor. **No se pierde ningún
  dato**, porque las cachés son copias de la verdad del servidor — el
  motivo exacto por el que la cola de fotos, que no es copia de nada, queda
  fuera.

## 3. Cambios por clase

- `DataStoreClientsCache` y `DataStoreClosingsCache`: reciben un
  `SnapshotCipher` por constructor (lo provee `AppModule`).
  - `save(...)`: guarda `cipher.encrypt(json)` en lugar del JSON en claro.
  - `load(...)`: descifra; si el blob no descifra (legado, clave ajena,
    corrupto), **purga esa entrada** del DataStore (para que el claro no
    quede dormido en disco) y devuelve `null`.
  - `clear()`: sin cambios — la limpieza de sesión de la Fase 2 sigue
    vaciando ambas cachés igual.
- `AppModule`: provee el `SnapshotCipher` (singleton) y lo pasa a los dos
  proveedores de caché. Ningún otro binding cambia.
- Interfaces `ClientsCacheStore` / `ClosingsCacheStore`: sin cambios; los
  repositorios y las pantallas no se enteran.

## 4. Migración de instalaciones existentes: descartar y resincronizar

No se migra ningún dato. Al actualizar la app:

1. El primer `load()` de cada caché encuentra el snapshot **en claro**
   (sin prefijo `v1.`), lo trata como inválido, lo **purga del disco** y
   devuelve `null`.
2. Con red, el repositorio descarga el snapshot fresco y `save()` lo
   escribe ya cifrado. Sin red en ese primer momento, la pantalla muestra
   el error de red honesto de siempre en lugar del snapshot viejo — el
   mismo comportamiento que ya existe cuando no hay caché.
3. La cola de fotos no participa en la actualización: ni se lee ni se
   escribe desde esta fase.

## 5. Verificación prevista

- Suite JVM completa en verde, con tests nuevos de la capa de cifrado:
  ida y vuelta cifrar/descifrar; clave incorrecta o ausente → descarte y
  resincronización sin romper la app; valor legado en claro → invalidación
  y purga al cargar; el valor guardado en disco no contiene el nombre de
  un cliente en claro.
- Emulador contra el desechable de RMA: login, clientes y fechamentos con
  normalidad; inspección del almacenamiento de la app buscando un nombre
  de cliente conocido en claro (no debe aparecer); cierre de sesión sigue
  limpiando; la cola de fotos sigue operando en claro (subida de una foto
  de visita al desechable).

## 6. Impacto en la guía del cliente

**Ninguno.** El cifrado es transparente para el operario: ninguna pantalla,
texto ni flujo cambia. Bastará una línea en las notas de la release
conjunta («las copias locales de clientes y fechamentos quedan cifradas en
el teléfono»).
