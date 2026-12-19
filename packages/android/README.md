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

## Estado: Fase 1, incremento 1 — esqueleto y login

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
Los módulos del MVP (Dashboard con radar, Lançamentos, Peças con fotos,
Fechamento, centro de avisos y actualización no bloqueante) llegan en los
siguientes incrementos de la Fase 1; sus rutas ya existen con pantallas
honestas de «em breve». Suporte y la mascota quedan solo en la web.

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
