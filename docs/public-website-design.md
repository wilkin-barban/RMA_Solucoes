# Diseño del sitio web público y vista previa del chat inteligente (`pt-BR`)

> **Direcciones elegidas:** Wilkin eligió la Opción 1, Technical Bento Catalog (`prototypes/site-1.html`), para `/`, y la Opción 4, Central Noturna (`prototypes/app-4.html`), para `/app`. Siguen siendo prototipos de diseño; no se implica ninguna implementación en producción.

Plano de diseño del sitio web público (`packages/site`, modo `Persuade`) de **RMA Soluções Industriais**, preparado para la revisión visual del cliente antes de generar imágenes o escribir código frontend.

## Resumen de la dirección de diseño

- **Mundo estético:** catálogo limpio de ingeniería industrial: superficie de taller luminosa (`#F8FAFC`) que transmite precisión y limpieza apta para alimentos, anclada por bloques estructurales **Steel Navy (`#0F2942`)** y acentos de acción **Safety Amber (`#E86F1A`)**.
- **Objetivo principal del visitante:** entender de inmediato el alcance completo de servicios industriales y piezas de RMA, e iniciar el contacto por el canal más rápido (WhatsApp, teléfono o correo).
- **Idioma:** portugués brasileño (`pt-BR`), registro industrial B2B directo.

---

## Arquitectura de información de la página (secciones 1–6)

Los textos entre comillas de la interfaz se conservan en pt-BR, tal como se muestran en el sitio.

| Sección | Propósito | Contenido y elementos centrales |
|---------|---------|-------------------------|
| **1. Cabecera** | Navegación instantánea y contacto urgente | Logotipo horizontal RMA (`logo-concept-primary`), enlaces ancla (`Serviços`, `Equipamentos`, `Atendimento`, `Contato`), botón CTA principal de **WhatsApp** |
| **2. Hero** | Posicionamiento y conversión en 5 segundos | Titular que cubre mantenimiento de maquinaria industrial + piezas en Curitiba y la RMC; insignia activo desde **2015**; CTA dobles (*Solicitar Atendimento via WhatsApp* + *Ver Serviços*); ilustración/imagen hero a medida |
| **3. Catálogo de servicios (4 pilares)** | Mostrar con claridad el alcance CNAE completo | 1) *Manutenção Preventiva e Corretiva*, 2) *Refrigeração & Câmaras Frias*, 3) *Elétrica, Pneumática & Automação*, 4) *Peças, Ferragens & Ferramentas* |
| **4. Sectores y equipos** | Prueba concreta de amplitud técnica | Muestra dividida que cubre **líneas de alimentos y panadería** (hornos, laminadoras, flowpacks, dosificadoras, cámaras frigoríficas) y **maquinaria industrial general** (motores, bombas, compresores, prensas hidráulicas, cintas transportadoras) con 3 visuales de servicio a medida |
| **5. Modelos de servicio y confianza** | Convertir llamadas sueltas en abonos | Comparación: *Atendimento Avulso / Emergencial* frente a *Contrato Mensal Preventivo* (inspecciones programadas, respuesta prioritaria, informes estructurados de horas y equipos); franja de confianza real (`CNPJ 22.248.823/0001-73`, activo desde `03/2015`, base Fazendinha/Curitiba) |
| **6. Pie de contacto y cobertura** | Eliminar toda fricción para llegar a Ronaldo | WhatsApp `(41) 99776-0585`, teléfono, correo, lista de cobertura Curitiba/RMC (Fazendinha, CIC, Araucária, São José dos Pinhais), referencia al mapa de Fazendinha, pie legal con la Razão Social |

---

## Imágenes a medida planificadas (por generar tras la aprobación del diseño)

Cuatro activos visuales a medida que coinciden con la estética industrial `#0F2942` / `#E86F1A` / `#F8FAFC` (sin fotos de oficina de stock, sin logotipos de clientes fabricados):

1. **Visual hero:** técnico de precisión calibrando equipos de producción industrial de acero inoxidable y un panel de control en un entorno de planta luminoso y limpio.
2. **Mecánica y líneas de producción:** detalle limpio de rodillos transportadores de acero inoxidable, cadenas de transmisión, engranajes y rodamientos de precisión.
3. **Refrigeración y sistemas térmicos:** unidad compresora de cámara frigorífica comercial/industrial, tuberías aisladas y manómetros.
4. **Automatización eléctrica y neumática:** armario de control industrial ordenado con disyuntores de carril DIN, relés, sensores y actuadores neumáticos.

---

## Botón de chat inteligente — vista previa visual y especificación del componente

Como en una fase posterior (`v2`) se añadirá un asistente de IA, el sitio web público v1 reserva el espacio del widget flotante inferior derecho y demuestra de inmediato a Ronaldo la **vista previa de la interacción visual**, sin fingir respuestas de IA en vivo.

### Vista previa visual (estados de escritorio y móvil)

#### Estado A — Lanzador flotante contraído (predeterminado al desplazar)

```text
                                        +-----------------------------------+
                                        | [O]  Atendimento RMA  [WhatsApp]  |
                                        +-----------------------------------+
                                           ^
                                    Punto de estado sutil Safety Amber (#E86F1A)
                                    Contenedor píldora Steel Navy (#0F2942)
```

- **Posición:** fijo abajo a la derecha (`20px` de margen en escritorio, `16px` en móvil), libre del contenido principal y sin solapar nunca los enlaces del pie.
- **Objetivo táctil:** altura mínima de `48px` (objetivo de accesibilidad `>= 44x44px`).

#### Estado B — Tarjeta expandida de vista previa de clasificación rápida (comportamiento activo `v1`)

Al hacer clic en el lanzador se abre un cajón de clasificación compacto y de alto contraste (`340px` de ancho en escritorio, hoja inferior en móvil) que preestructura la consulta antes de abrir WhatsApp, mostrando con claridad la insignia del asistente de IA planificado:

```text
+--------------------------------------------------+
| [RMA]  Assistente Técnico RMA             [ X ]  |
|        Atendimento rápido · IA em breve          |
+--------------------------------------------------+
|  Olá! Como podemos ajudar sua fábrica hoje?      |
|                                                  |
|  Escolha o tipo de demanda:                      |
|                                                  |
|  [ > Parada urgente de máquina            ]      |
|  [ > Manutenção preventiva / orçamento    ]      |
|  [ > Peças, ferragens ou componentes      ]      |
|  [ > Contrato mensal de atendimento       ]      |
|                                                  |
|  Equipamento ou cidade (opcional):               |
|  +--------------------------------------------+  |
|  | Ex.: Forno / Flowpack — CIC Curitiba       |  |
|  +--------------------------------------------+  |
|                                                  |
|  [  Enviar agora no WhatsApp (41) 99776-0585  ]  |
+--------------------------------------------------+
|  Modo v1: encaminha com resumo pronto p/ WhatsApp|
+--------------------------------------------------+
```

#### Estado C — Evolución futura del chat con IA `v2` (tras el lanzamiento)

```mermaid
flowchart LR
    V1["v1: cajón de clasificación<br/>tema rápido + entrada de equipo<br/>-> derivación a WhatsApp prellenada"]
    V2["v2: motor de chat inteligente<br/>preguntas y respuestas automatizadas sobre servicios RMA,<br/>clasificación de urgencia y captación de leads<br/>-> derivación a WhatsApp / CRM"]
    V1 -->|"Cambiar el adaptador dentro del mismo espacio de UI"| V2
```

- **Aislamiento arquitectónico:** implementar como un componente aislado `<AssistantLauncher />` en `packages/site`, respaldado por una interfaz simple `mode: "whatsapp-triage" | "ai-chat"`, de modo que actualizar a un backend de IA más adelante requiera **cero rediseño de layout**.
- **Accesibilidad y barreras de UX:**
  - La tecla `Esc` y el botón de cierre `[ X ]` contraen el cajón y devuelven el foco limpiamente al lanzador.
  - Respeta `prefers-reduced-motion` (sin animaciones de rebote/pulso).
  - Nunca bloquea el desplazamiento ni se abre solo sin invitación en la primera carga.
- **Antiobjetivos (lo que no debe fingirse):**
  - No fingir una conversación de «la IA está escribiendo...» en la v1 si no hay backend LLM conectado; etiquetar `"IA em breve"` / `"encaminha para WhatsApp"` con transparencia, para que los visitantes con fallos urgentes de máquina nunca se sientan engañados.

## Textura de superficie y movimiento (implementado)

Skills aplicadas: `impeccable` (`animate`, `delight`, `craft-floor`), `frontend-design` y `gentle-ui-design`.

- **Superficie:** lienzo crema cálido con una fina cuadrícula de puntos de papel de ingeniería, lavados ambientales suaves melocotón/lavanda y una cuadrícula técnica enmascarada detrás del hero. Las bandas de equipos y cobertura usan la misma textura de papel de medición con menor densidad. Sin ruido genérico ni `feTurbulence`.
- **Momento focal:** el hero se ensambla una vez: revelado del titular por recorte, subida del texto guía/CTA, despliegue del marco de la foto y el engranaje de arcilla que inicia su rotación lenta solo mientras el hero está en pantalla.
- **Movimiento de apoyo:** las tarjetas de servicio se escalonan al entrar en el viewport; la imagen de equipos se atenúa mientras se decodifica la foto recién elegida y después reaparece; las flechas se desplazan al pasar el cursor; la cabecera gana una superficie translúcida con desenfoque tras el desplazamiento; los marcadores de FAQ rotan.
- **Hover:** las tarjetas conservan su posición y llevan el movimiento en su icono, la flecha del enlace y la sombra, para que los objetivos del puntero nunca se muevan.
- **Movimiento reducido:** toda entrada, el bucle del engranaje, el paralaje y el fundido cruzado de imágenes se desactivan o pausan bajo `prefers-reduced-motion`, mientras el contenido permanece visible.
- **Rendimiento:** el movimiento usa transform, opacity, filter, color, clip-path y el `right` del subrayado de navegación; no se añadió ninguna biblioteca de movimiento.
