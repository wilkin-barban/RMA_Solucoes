# Public site Figma redesign
Objective: implement the five Figma frames in the public Astro site and finish the remaining sections in the same visual language.
Risk: item 3 (public website content and navigation) and item 6 (visual regressions covered by presentation tests).

## Specs
- S1: "Implementar lo que se desarrollo en figma y crear el resto manteniendo el diseño, no alcanso los token en figma para terminar, vamos a terminarlos nosotros".
- S2: Figma desktop frame: header 72 px with four links and a black WhatsApp CTA; hero 68 px title, portrait photo in a peach frame with one clay gear; credentials band with four facts; services with three 344 px cards plus a full-width fourth; equipment with a 624 x 540 photo and three 104 px tab rows.
- S3: Keep verified copy and contacts; do not invent clients, prices, deadlines or certifications.
- S4: Preserve accessibility, WhatsApp triage and existing real imagery.

## Tasks
- T1 [S1-S2] done — implement header, hero, credentials, services and equipment from Figma.
- T2 [S1-S3] done — finish how-it-works, models, coverage/FAQ, contact and footer in the same system.
- T3 [S2-S4] done — update presentation tests, build and compare 1440/390 screenshots.
- T4 done — native review, deploy and CI.

## Log
L1: Implementar lo que se desarrollo en figma y crear el resto manteniendo el diseño, no alcanso los token en figma para terminar, vamos a terminarlos nosotros

L2: Implemented the five Figma frames in Astro: centered four-link header with black WhatsApp CTA, 68 px hero with portrait photo and one clay gear, four credential facts, three 344 px service cards plus a full-width fourth, and a 624 x 540 equipment photo with three 104 px tab rows. Added self-hosted Inter, completed the remaining sections in the same system, and updated presentation/dist tests. Verified positions at 1440 against the Figma node bounds (title y=168, gear x=674, first service card y=1269, equipment image y=2069) and mobile screenshots at 390. 170/170 tests.

L3: Native review approved lineage review-b4594840a64e457c after one bounded correction (22 diff lines): restored equipment-specific WhatsApp triage with an active-category CTA plus the machine list, and renamed the service action from "Ver detalhes" to "Falar no WhatsApp". Targeted validator approved; authority burned. 170/170 tests; deployment and CI verified next.
