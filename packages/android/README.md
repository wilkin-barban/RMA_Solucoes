# Central Noturna — app Android

Aplicación Android nativa de Central Noturna (RMA Soluções): el mismo panel
operativo de `/app` en el teléfono del operador, con el mismo backend y las
mismas reglas. La interfaz de la app es íntegramente pt-BR; esta
documentación del repositorio va en español, como el resto del proyecto.

- **Diseño:** B «Clara» (tarjetas grandes redondeadas, fondo claro aireado,
  degradado índigo→violeta como acento único).
- **Stack:** Kotlin + Jetpack Compose (Material 3), MVVM, Hilt,
  Retrofit/OkHttp con kotlinx.serialization, DataStore, sesión cifrada con
  clave en el Android Keystore y desbloqueo biométrico.
- **Paquete:** `com.rmasolucoes.app` · **versionCode 1 · versionName 0.1.0**
  (el `versionCode` es el número que compara `GET /api/app/latest-release`).

## Estado: Fase 1, incremento 2 — Dashboard

Incluye el proyecto completo y navegable (Início, Lançamentos, Fechamento y
Mais en el grafo final) y el **login real contra el backend**:

- correo y contraseña, con los pasos de 2FA del servidor
  (`login`, `login/mfa` y `login/recovery` con código de recuperación);
- el login declara el origen de sesión de la Fase 0.2
  (`client: "android"` y `deviceName` con fabricante y modelo);
- cada petición lleva `x-correlation-id` (Fase 0.2);
- el refresh token se guarda **cifrado** (AES-GCM, clave en el Keystore) y la
  contraseña no se guarda nunca; la reentrada es por **biometría** sobre la
  sesión guardada (decisión 5A), con renovación automática por rotación;
- cierre de sesión real (revoca en el servidor y borra el dispositivo);
- errores en pt-BR desde un catálogo acotado: los códigos del servidor nunca
  se muestran crudos.

Tras el login, Início confirma la sesión viva leyendo `GET /api/auth/me`.

### Incremento 2 — el Dashboard (Início)

El Início ya es el Dashboard del diseño B «Clara», con cada dato leído del
servidor (la app nunca calcula dinero):

- **Total del mes**: suma de los `totals.amountCents` de
  `GET /api/contracts/:id/months/:month/summary` de los contratos activos,
  con el número de visitas y, por cliente, su total y su modalidad
  (Por hora / Abono —con la cuota usada— / Mensal fixo).
- **Radar de pendencias**: `GET /api/support/radar` (las mismas del panel
  web, máximo 3) con su `total` («+N mais pendências»); los títulos usan la
  misma redacción pt-BR de la web. Tocar una pendencia lleva a Fechamento.
- **Campana con contador**: `unreadCount` de `GET /api/inbox` (Fase 0.3), que
  abre el **centro de avisos**: lista del buzón con marcar leído al tocar y
  «Marcar todos como lidos» (`POST /api/inbox/:id/read`, `/read-all`).
- **Tarjeta de actualización no bloqueante** (§12): al abrir el Dashboard se
  consulta `GET /api/app/latest-release`; si hay una versión mayor, una
  tarjeta —nunca un diálogo— muestra la versión y sus notas («Ver
  novidades») y se descarta con «Agora não», sin reofrecerse en una semana.
  `minSupportedVersionCode` se lee pero no bloquea nada. La descarga e
  instalación llegan en el incremento del sistema de actualización.
- **Caché de lectura** (decisión 2A): el último Dashboard bueno se guarda en
  DataStore y, sin conexión, se muestra con el aviso «Sem conexão — mostrando
  os dados de [hora]»; un 401 nunca se enmascara con la caché.
- En builds de depuración, `app/src/debug/` permite HTTP solo hacia
  `10.0.2.2`/`localhost` para probar contra un backend local desechable en el
  emulador; la build de release sigue siendo HTTPS-only.

Los módulos restantes del MVP (Lançamentos, Peças con fotos, Fechamento y el
sistema de descarga/instalación de actualizaciones) llegan en los siguientes
incrementos de la Fase 1; sus rutas ya existen con pantallas honestas de
«em breve». Suporte y la mascota quedan solo en la web.

## Compilar y probar

Requiere JDK 17 y el Android SDK (plataforma 34, build-tools 34).

```bash
cd packages/android
./gradlew testDebugUnitTest   # lógica de sesión y login en JVM
./gradlew assembleDebug       # APK de depuración en app/build/outputs/apk/debug/
```

## URL de la API

La URL base es configuración de compilación, no una constante en el código:

- por defecto, producción: `https://rmasolucoes.duckdns.org/`;
- se cambia con `-PapiBaseUrl=<url>` o la variable `RMA_API_BASE_URL`
  (debe ser una URL http(s) absoluta con barra final; desde el emulador, el
  backend local se alcanza en `http://10.0.2.2:<puerto>/`).

## Icono

El lanzador usa el emblema del panel (`branding/logo-concept-icon.png`, el
icono que la guía de marca reserva para la app Android), generado en las
densidades `mipmap-*` y como primer plano adaptativo; la pantalla de login
muestra el mismo emblema (`res/drawable-nodpi/app_logo.png`, derivado del
favicon de 192 px del panel).

## Publicación

**Este incremento no publica nada.** La publicación del APK es un acto
posterior con su propia puerta: cuando Wilkin lo autorice, el APK firmado se
probará primero en el emulador y después se publicará en el servidor con la
herramienta de la Fase 0.4 (`publish-app-release`), con sus notas de versión
en pt-BR — sin notas, la versión no se anuncia.
