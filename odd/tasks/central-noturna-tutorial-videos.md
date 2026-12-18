# Central Noturna — videos tutoriales externos al repositorio

## Specs

- **S1 — Propósito:** cuatro videos cortos enseñan a una persona que ve Central Noturna por primera vez a llevar un cliente desde el alta hasta el fechamento pagado. No cubren casos de error; ese será otro material si Wilkin lo pide.
- **S2 — Un cliente por video:** cada video es autocontenido y sigue un tipo de contrato distinto, con datos ficticios y totales calculados de antemano.
- **S3 — Voz y pantalla:** narración en pt-BR sencillo con la voz elegida por Wilkin entre las muestras presentadas (opción 3, cálida y cercana), cursor visible, resaltado del elemento antes del clic y sincronía entre cada segmento narrado y su acción.
- **S4 — Fuera del repo por decisión expresa:** ningún video, audio, captura ni toma se sube a GitHub ni a ningún repositorio. Los archivos finales viven en la PC Ubuntu de Wilkin.
- **S5 — Producción no se usa para grabar:** la grabación se hizo en una instancia desechable local con base propia. La producción real y sus dos clientes de ejemplo no se tocaron.

## Videos entregados

Carpeta final en la PC Ubuntu: `~/Vídeos/Tutorial-Central-Noturna/`.

| Archivo | Contrato y recorrido | Duración final | Total mostrado |
|---|---|---:|---:|
| `01-contrato-por-hora.mp4` | Cliente por hora: alta, vigencia, equipo, 3 visitas, fechamento y pago | 5:35 | R$ 2.190,00 |
| `02-abono-com-visitas-incluidas.mp4` | Abono con 4 incluidas: incluidas a R$ 0,00, excedente y pieza con fotos Antes/Depois | 5:23 | R$ 1.789,90 |
| `03-abono-sem-visitas-incluidas.mp4` | Abono con 0 incluidas: todas las visitas cobran desde la primera | 5:00 | R$ 1.595,00 |
| `04-mensal-fixo.mp4` | Mensal fixo: visitas incluidas y un servicio extra | 5:14 | R$ 2.255,00 |

Formato verificado en los cuatro: MP4, vídeo H.264 a 1920×1080 y audio AAC. Cada histórico final quedó en **Pago**. Las duraciones regrabadas difieren como máximo unos segundos de la primera producción.

## Guion y entorno de grabación

- **Guion:** `~/workspace/user/files/Guion-Video-Tutorial-RMA.md`, construido desde la guía 2.0 de Suporte, con 12 segmentos por video, texto exacto de narración, acción en pantalla, elemento a resaltar y duración estimada. Wilkin lo aprobó antes de grabar.
- **Entorno:** `~/rma-tutorial/` en la PC Ubuntu, con una copia del código `main 192ee9e`, base SQLite propia en `~/rma-tutorial/data/`, arranque `~/rma-tutorial/iniciar.sh`, parada `~/rma-tutorial/parar.sh` y URL local `http://127.0.0.1:5297/app/`. La credencial desechable de ese entorno no se reproduce en esta ficha.
- **Datos:** ningún cliente del tutorial se sembró por adelantado; cada uno se creó en cámara y la base desechable se reinició por video para que en pantalla solo apareciera el cliente de ese recorrido.
- **Fotos del video 2:** imágenes de prueba en `~/rma-tutorial/fotos/antes.jpg` y `depois.jpg`.
- **Intermedios:** scripts, 48 audios de segmento, tomas, registros y fotogramas de control en `~/rma-tutorial/app/gravar/`.
- **Cierre:** entorno apagado con `parar.sh` al terminar; el puerto local dejó de responder.

## Incidencia del zoom y la mascota

### Primera producción

Los cuatro videos salieron correctos en flujo, voz, totales y formato, pero **sin la mascota visible**. La primera explicación tentativa —que el proveedor sintético local no la renderizaba— quedó refutada por la investigación posterior y no debe repetirse como causa.

### Causa comprobada

La mascota, su radar y el panel de soporte se posicionan en coordenadas sin zoom. La grabación aplicaba zoom CSS `1.25` al cuerpo, por lo que su esquina se renderizaba aproximadamente en `2265×1215`, fuera del encuadre 1920×1080. La mascota estaba activada; simplemente quedaba fuera de pantalla.

### Corrección aplicada solo al guion de grabación

- Se añadió a `gravar.mjs` una compensación de zoom anidado `0.8` sobre `.rma-mascot`, `.support-nudge` y `.support-flyout`: `1.25 × 0.8 = 1`, de modo que esos elementos fijos recuperan su tamaño y esquina reales sin quitar el 125 % al resto de la interfaz.
- El cierre del radar se actualizó al botón real «Agora não», con reintentos tras el login.
- Los scripts originales quedaron preservados como `gravar.mjs.orig` y `assemble.py.orig`.
- **No se modificó el proyecto ni producción.**

### Prueba y regrabación

1. Primero se hizo una prueba de 1 minuto recorriendo Visão geral, Parâmetros, Equipamentos, Lançamentos, Fechamento e Histórico, midiendo geometría y fotogramas.
2. La mascota quedó dentro del encuadre en todos los módulos, en su esquina inferior derecha y a su tamaño real de 88 px.
3. El radar apareció al entrar, se cerró y no reapareció durante la navegación de la prueba.
4. Wilkin autorizó regrabar; se reutilizaron el guion y los 48 audios, y los MP4 finales sustituyeron a los anteriores solo tras verificarlos.

En el escaneo de fotogramas de los MP4 finales, la mascota aparece en el 97 % de las muestras de los videos 1–3 y en el 94 % del video 4. El resto corresponde a la portada y a momentos en que el propio panel la oculta, por ejemplo con un diálogo abierto.

Durante el primer montaje de la regrabación, `assemble.py` eligió por error tomas WebM antiguas en los videos 1 y 2. Se detectó al revisar fotogramas, se corrigió para usar la ruta exacta registrada por cada grabación y se remontaron desde las tomas nuevas sin regrabar. Las versiones sin mascota quedaron preservadas en `~/rma-tutorial/videos-sem-mascota/` para comparación.

## Tasks

- **T1 | S1–S5 | hecho** — Producir, verificar y entregar los cuatro videos fuera del repo.
- **T2 | S4 | permanente** — No copiar los MP4 ni sus intermedios a este repositorio.
- **T3 | S1 | futuro no autorizado** — Un video de errores o de Suporte/mascota requiere guion y autorización nuevos; no se deduce de este trabajo.

## Log

- **L1:** La voz se eligió antes de producir: opción 3 de las muestras pt-BR presentadas a Wilkin.
- **L2:** La verificación no se limitó a `ffprobe`: se revisaron fotogramas de portada, formularios, resaltados, fechamento e histórico, y los totales se comprobaron en pantalla antes de aceptar cada recorrido.
- **L3:** La causa del zoom es la explicación válida de la ausencia inicial de la mascota. La hipótesis del proveedor sintético quedó descartada por la medición geométrica y por la prueba corregida.
