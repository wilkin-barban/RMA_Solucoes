# Public Website Design & Intelligent Chat Preview (`pt-BR`)

> **Selected directions:** Wilkin chose Option 1, Technical Bento Catalog (`prototypes/site-1.html`), for `/`, and Option 4, Central Noturna (`prototypes/app-4.html`), for `/app`. These remain design prototypes; no production implementation is implied.

Design blueprint for the public website (`packages/site`, `Persuade` mode) of **RMA Soluções Industriais**, prepared for client visual review before generating imagery or writing frontend code.

## Design Direction Summary

- **Aesthetic World:** Clean *Industrial Engineering Catalog* — bright workshop surface (`#F8FAFC`) conveying precision and food-grade cleanliness, anchored by **Steel Navy (`#0F2942`)** structural blocks and **Safety Amber (`#E86F1A`)** action accents.
- **Primary Visitor Goal:** Understand RMA's complete industrial service and parts scope immediately, and initiate contact through the fastest channel (WhatsApp, phone, or email).
- **Language:** Brazilian Portuguese (`pt-BR`), direct B2B industrial register.

---

## Page Information Architecture (Sections 1–6)

| Section | Purpose | Core Content & Elements |
|---------|---------|-------------------------|
| **1. Header** | Instant navigation & urgent contact | Horizontal RMA logo (`logo-concept-primary`), anchor links (`Serviços`, `Equipamentos`, `Atendimento`, `Contato`), primary **WhatsApp** CTA button |
| **2. Hero** | 5-second positioning & conversion | Headline covering industrial machinery maintenance + parts in Curitiba & RMC; active since **2015** badge; dual CTAs (*Solicitar Atendimento via WhatsApp* + *Ver Serviços*); bespoke hero illustration/image |
| **3. Service Catalog (4 Pillars)** | Showcase full CNAE scope clearly | 1) *Manutenção Preventiva e Corretiva*, 2) *Refrigeração & Câmaras Frias*, 3) *Elétrica, Pneumática & Automação*, 4) *Peças, Ferragens & Ferramentas* |
| **4. Sectors & Equipment** | Concrete proof of technical breadth | Split showcase covering **Food & Bakery Lines** (ovens, laminators, flowpacks, depositors, cold rooms) and **General Industrial Machinery** (motors, pumps, compressors, hydraulic presses, conveyors) with 3 custom service visuals |
| **5. Service Models & Trust** | Convert one-off calls into retainers | Comparison: *Atendimento Avulso / Emergencial* vs. *Contrato Mensal Preventivo* (scheduled inspections, priority response, structured hour & equipment reporting); real trust strip (`CNPJ 22.248.823/0001-73`, active since `03/2015`, Fazendinha/Curitiba base) |
| **6. Contact & Coverage Footer** | Remove all friction to reach Ronaldo | WhatsApp `(41) 99776-0585`, phone, email, Curitiba/RMC service coverage list (Fazendinha, CIC, Araucária, São José dos Pinhais), Fazendinha map reference, legal Razão Social footer |

---

## Planned Bespoke Imagery (To Generate After Design Sign-Off)

Four custom visual assets matching the `#0F2942` / `#E86F1A` / `#F8FAFC` industrial aesthetic (no stock office photos, no fabricated client logos):

1. **Hero Visual:** Precision technician calibrating stainless-steel industrial production equipment and control panel in a bright, clean plant environment.
2. **Mechanics & Production Lines:** Clean detail of stainless conveyor rollers, drive chains, gears, and precision bearings.
3. **Refrigeration & Thermal Systems:** Commercial/industrial cold-room compressor unit, insulated piping, and pressure gauges.
4. **Electrical & Pneumatic Automation:** Neat industrial control cabinet with DIN-rail breakers, relays, sensors, and pneumatic actuators.

---

## Intelligent Chat Button — Visual Preview & Component Spec

Because an AI assistant will be added in a later phase (`v2`), the v1 public website reserves the bottom-right floating widget slot and demonstrates the **visual interaction preview** to Ronaldo right away—without faking live AI responses.

### Visual Preview (Desktop & Mobile States)

#### State A — Collapsed Floating Launcher (Default on Scroll)

```text
                                        +-----------------------------------+
                                        | [O]  Atendimento RMA  [WhatsApp]  |
                                        +-----------------------------------+
                                           ^
                                    Safety Amber (#E86F1A) subtle status dot
                                    Steel Navy (#0F2942) pill container
```

- **Position:** Fixed bottom-right (`20px` inset on desktop, `16px` on mobile), clear of primary content and never overlapping footer links.
- **Touch Target:** Minimum `48px` height (`>= 44x44px` accessibility target).

#### State B — Expanded Quick-Triage Preview Card (`v1` Active Behavior)

Clicking the launcher opens a compact, high-contrast triage drawer (`340px` width on desktop, bottom sheet on mobile) that pre-structures the inquiry before opening WhatsApp—while showing the planned AI assistant badge clearly:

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

#### State C — Future `v2` AI Chat Evolution (Post-Launch)

```mermaid
flowchart LR
    V1["v1: Triage Drawer<br/>Quick topic + equipment input<br/>-> Pre-filled WhatsApp handoff"]
    V2["v2: Intelligent Chat Engine<br/>Automated Q&A on RMA services,<br/>urgency triage & lead capture<br/>-> WhatsApp / CRM handoff"]
    V1 -->|"Swap adapter inside same UI slot"| V2
```

- **Architectural Isolation:** Implement as an isolated `<AssistantLauncher />` component in `packages/site` backed by a simple `mode: "whatsapp-triage" | "ai-chat"` interface so upgrading to an AI backend later requires **zero layout redesign**.
- **Accessibility & UX Guardrails:**
  - `Esc` key and close `[ X ]` button collapse the drawer and return focus cleanly to the launcher.
  - Respects `prefers-reduced-motion` (no bouncing/pulsing animations).
  - Never blocks scrolling or auto-opens uninvited on first page load.
- **Anti-Goals (What Must Not Be Faked):**
  - Do **not** fake an "AI typing..." conversation in v1 if no LLM backend is connected; label `"IA em breve"` / `"encaminha para WhatsApp"` transparently so visitors with urgent machine failures never feel tricked.

## Surface Texture and Motion (implemented)

Skills applied: `impeccable` (`animate`, `delight`, `craft-floor`), `frontend-design`, and `gentle-ui-design`.

- **Surface:** warm cream canvas with a fine engineering-paper dot grid, soft peach/lavender ambient washes, and a masked technical grid behind the hero. Equipment and coverage bands use the same measurement-paper texture at lower density. No generic noise or `feTurbulence`.
- **Focal moment:** the hero assembles once — headline clip-reveal, lead/CTAs rising, photo frame unfolding, and the clay gear starting its slow rotation only while the hero is on screen.
- **Supporting motion:** service cards stagger when they enter the viewport; the equipment image dims while the newly selected photo decodes, then fades back; arrows shift on hover; the header gains a translucent blurred surface after scroll; FAQ markers rotate.
- **Hover:** cards keep their position and carry motion in their icon, link arrow, and shadow so pointer targets never move.
- **Reduced motion:** every entrance, the gear loop, the parallax, and the image crossfade are disabled or paused under `prefers-reduced-motion`, while content remains visible.
- **Performance:** motion uses transform, opacity, filter, color, clip-path and the nav underline's `right`; no motion library was added.
