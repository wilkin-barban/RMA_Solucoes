# Part photos blocked by the content security policy

Objective: make part photos visible again in production. The panel renders each photo from a `blob:` URL it creates after fetching the image with the session token; the deployed CSP allowed only `'self'` and `data:`, so every thumbnail was blocked and showed a broken image.

## Specs

- S1: «Veo que en el flujo de ejemplos no creaste ni colocaste imágenes de antes y después (…) quiero probar el flujo de trabajo completo, incluído las imágenes reales y lo que podemos hacer con ellas, como intervinen en el cálculo».
- S2: `docker/nginx.conf` allows `blob:` in `img-src`, which is the source the panel uses for authenticated photos.
- S3: The deploy test pins the `blob:` allowance so a later policy edit cannot silently break the photos again.
- S4: No other directive changes: script, style, font, connect and frame policies stay as they were.

## Tasks

- T1 [S2,S3,S4] — Fix the policy and pin it; done.

## Log

- L1: Reproduced in production: the browser console reported `Loading the image 'blob:…' violates the following Content Security Policy directive: "img-src 'self' data:"`, and both thumbnails had `naturalWidth: 0`.
- L2: `packages/site/test/deploy.test.mjs` now asserts `img-src 'self' data: blob:`.
