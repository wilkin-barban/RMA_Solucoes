# pt-BR reading for native date and time fields

Objective: keep the native date and time controls, but show the pt-BR reading beside each one so the operator never reads an ambiguous `mm/dd/yyyy` or a 12-hour clock. Branch `main`.

## Specs

- S1: «vamos con la propuesta G del informe».
- S2: Every `input[type=date]` and `input[type=time]` in the panel that holds a valid value shows the pt-BR reading directly below it: `dd/mm/yyyy` for dates and 24-hour `HH:MM` for times (for example `08:00`, never `08:00 AM`).
- S3: The reading comes from the stored value, never from the browser locale: an impossible date (`2026-02-29`, `2026-13-01`) or an invalid time (`24:00`, `08:75`) produces no reading instead of a wrong one.
- S4: An empty or absent value shows no reading, so an optional field never displays a placeholder date.
- S5: The native control keeps behaving exactly as before (same value, same change handler, same validation and required flags); the reading is presentational only.
- S6: Covered fields: rate vigência start and end, rate band start/end times, holiday date, entry date and times, entry wizard date and times, and the external invoice issue date. The month selector and other non-date fields are untouched.
- S7: All existing tests keep passing; the reading is exposed with the `field-reading` class and is not announced as a separate form control.

## Tasks

- T1 [S2,S3,S4,S6] — Reading helpers with validation and tests; done.
- T2 [S2,S5,S6] — Apply the reading to every date and time field; render tests; done.
- T3 [S7] — Suite and browser QA with an `en-US` locale, desktop and mobile; done.

## Log

- L1: «vamos con la propuesta G del informe».
- L2: Browser QA runs with `locale: 'en-US'` on purpose: the native control renders `mm/dd/yyyy` and `08:00 AM`, while the reading must stay `04/12/2026` and `08:00`.
- L3: `dateReading` and `timeReading` live in `format.js` and validate before formatting: impossible dates and out-of-range times yield an empty string. The reading renders as a `field-reading` span inside the same label, so it is not a separate form control.
- L4: Applied to rate fields (start, end, three band times), holiday date, entry date and times, entry wizard date and times, and the external invoice issue date. Suite 468/468.
- L5: Browser QA 10/10 at 1440 and 390 with the page localized to `en-US`: the native control showed `mm/dd/yyyy` and `08:00 AM` while every reading stayed `dd/mm/yyyy` and `08:00`; an empty holiday date showed no reading and filled as `08/09/2026`.
