# Public site: Clay-inspired design
Objective: adapt the new user-provided `DESIGN.md` to RMA's public website.
Risk: item 3 (existing public-site interactions and contracts); preserve `/app` and verified RMA content.

## Specs
- S1: "no me gusto el diseño, cree un nuevo DESIGN.md, desarrolla la web publica por este DESIGN".
- S2: Apply the supplied `DESIGN.md` to the public site: cream canvas, dark CTAs, rounded components, colorful feature cards, responsive hierarchy and accessible contrast; adapt Clay-specific copy to real RMA content without inventing clients or products.
- S3: Preserve existing public functionality, real RMA imagery and `/app`; verify screenshots, tests, accessibility and no horizontal overflow.

## Tasks
- T1 [S1-S3] in_progress — implement public-site redesign and focused tests; worker; commit pending.
- T2 [S1-S3] pending — independent verification and browser inspection; verifier/parent; commit pending.

## Log
L1: no me gusto el diseño, cree un nuevo DESIGN.md, desarrolla la web publica por este DESIGN

L2: Implemented cream canvas with dark CTAs and 15px/24px rounded surfaces, saturated service cards, 3/2/1 service grid verified at 1440/768/390, and a hero still-life of machined parts (gear, bearing, hex nut) that never covers the technician. Real photo and logo preserved. Verification: site tests 14/14, full check 93/93 on Node 22.23.4, production audit 0; Chromium 1440x900 and 390x844 show all images loaded, zero document overflow and no console errors. Detector reports only the two warnings mandated by the supplied reference (Inter substitute and cream canvas); the stray non-palette border was replaced with the hairline token. App source untouched.
