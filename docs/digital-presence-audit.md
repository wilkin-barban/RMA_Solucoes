# Auditoría de presencia digital y dominios

Auditoría de línea base realizada el **2026-11-27** para **RMA Solução e Prestação de Serviços Ltda.** (`22.248.823/0001-73`).

## Hallazgo ejecutivo

La empresa tiene actualmente **cero presencia web pública propia**: sin sitio web corporativo, sin dominio `.br` registrado bajo su CNPJ, sin canales de redes sociales indexados y sin un Perfil de Empresa de Google enriquecido (fotos, reseñas, horarios o servicios).

## Auditoría de dominios (RDAP de `Registro.br` y comprobaciones HTTP)

### DNS activo del proyecto (operativo / staging)
- **`rmasolucoes.duckdns.org`** (verificado el `2026-11-27`): resuelve a **`13.140.37.20`**. El enrutamiento confirmado usa este único dominio (`/` para el sitio público Astro, `/app` para el panel React de Ronaldo y `/api` para la API Fastify); el vhost de Nginx y el certificado TLS aún no están desplegados.
- Adecuado de inmediato para alojar la API backend, el panel web privado de Ronaldo y la distribución/sincronización del APK Android; para la marca B2B pública y el SEO de Google en Curitiba, sigue recomendándose registrar más adelante un dominio `.com.br`.

### Comprobación de la entidad CNPJ
- La consulta a `https://rdap.registro.br/entity/22248823000173` devolvió **HTTP 404** (ningún dominio `.br` registrado a este CNPJ).

### Dominios parecidos registrados (pertenecen a otros negocios)

| Dominio | Titular registrado | Riesgo de colisión |
|--------|-------------------|----------------|
| `rmasolucoes.com.br` | *RMA Soluções em Aço Ltda.* (`52.572.894/0001-98`, Limeira/SP) | Alto: evitar confundir a los clientes |
| `rmasolucao.com.br` | *Rodrigo Medeiros Assunção Consultoria em Tecnologia* (`65.454.240/0001-01`) | Alto |
| `rmamanutencao.com.br` | *Ricardo Agudo Romão Junior* | Alto |
| `rma.com.br` | *RMA Construtora Ltda.* (`02.481.571/0001-10`) | Alto |

### Candidatos `.com.br` sin registrar (observados disponibles el `2026-11-27`)

| Dominio candidato | Encaje | Notas |
|------------------|-----|-------|
| `rmasolucoescuritiba.com.br` | Fuerte (SEO local) | Diferenciador geográfico claro frente a empresas de SP/SC |
| `rmasolucoespr.com.br` | Fuerte (SEO regional) | Bueno si atiende la Região Metropolitana / Paraná |
| `rmamaquinas.com.br` | Fuerte (claridad de servicio) | Comunica directamente reparación de maquinaria industrial y piezas |
| `rmaequipamentos.com.br` | Fuerte | Combina bien con los CNAE `33.14-7/99` + `46.63-0/00` |
| `rmaindustrial.com.br` | Fuerte | Posicionamiento B2B |
| `rmasolucoescwb.com.br` | Moderado | Variante corta con el código de aeropuerto de Curitiba |
| `rmaservicos.com.br` | Moderado | Genérico; se confunde fácilmente con empresas de outsourcing |
| `rmaprestacaodeservicos.com.br` | Bajo | Demasiado largo para compartirlo verbalmente |

> Los equivalentes `.com` probados (`rmasolucoes.com`, `rmasolucao.com`, `rmasolucoescuritiba.com`, `rmaservicos.com`, `rmasolucoescwb.com`) no devolvieron respuesta web activa en las comprobaciones de cabeceras HTTP. La disponibilidad debe verificarse con un registrador de dominios antes de comprar.

## Hallazgos de redes sociales, mapas y directorios

| Plataforma | Estado observado | Detalles |
|----------|-----------------|---------|
| Sitio web oficial | Ausente | El contacto registrado usa el correo gratuito `rmasolucoes@outlook.com.br` |
| Google Maps / Perfil de Empresa | Sin reclamar / mínimo | Sin ficha enriquecida indexada con fotos, logotipo, reseñas u horarios |
| Instagram | Ninguno indexado | Sin perfil público vinculado al CNPJ, la dirección, el teléfono o el propietario en Curitiba |
| Facebook | Ninguno indexado | Sin página empresarial verificada |
| LinkedIn | Ninguno indexado | Brecha importante para contratos B2B de mantenimiento industrial |
| YouTube | Ninguno indexado | Sin canal |
| Directorios locales | Solo espejos pasivos | Telelistas (`telelistas.com`) y raspadores de CNPJ (`juridicoonline`, etc.) reflejan los datos de la RFB |
| Reclame Aqui | Limpio / sin historial | Sin quejas ni perfil de reputación indexado |
| INPI (marcas registradas) | Ninguna indexada | Verificar directamente por CNPJ titular en `https://busca.inpi.gov.br/pePI/` antes de cerrar los visuales con marca |

## Mapa de colisión de nombres en Curitiba

Al configurar el SEO, el Perfil de Empresa de Google y los identificadores sociales, diferenciar explícitamente **RMA Soluções (Fazendinha — Manutenção Industrial)** de las entidades sin relación que comparten la sigla `RMA`:

- **RMA Soluções em TI Ltda.** (`20.892.974/0001-34`, Batel, Curitiba: reparación de computadoras/TI)
- **Rma Performance Ltda.** (`54.396.033/0001-21`, Portão, Curitiba: promoción de ventas)
- **RMA Automação** (`rma.ind.br`: Chapecó, SC)
- **RMA Advogados** (`rma.adv.br`: estudio jurídico con sede en São Paulo)
- **RMA Eletricista** (`48.945.373/0001-61`: ME eléctrica de Curitiba cerrada)

## Acciones prioritarias de visibilidad

- [ ] Registrar un dominio `.com.br` principal bajo el CNPJ `22.248.823/0001-73` (recomendado: `rmasolucoescuritiba.com.br` o `rmamaquinas.com.br`).
- [ ] Aprovisionar correo corporativo (`contato@<domain>.com.br`) en lugar de `@outlook.com.br`.
- [ ] Reclamar y verificar el **Perfil de Empresa de Google** (*Perfil da Empresa no Google*) con la dirección de Fazendinha, teléfono/WhatsApp verificado, categorías de servicio CNAE, horarios, logotipo y fotos reales del taller/servicio.
- [ ] Estandarizar los identificadores sociales en **Instagram**, **LinkedIn** y **WhatsApp Business**.
