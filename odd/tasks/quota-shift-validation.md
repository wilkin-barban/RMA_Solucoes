# Quota shift validation
Objective: refuse a visit insertion that would make a later visit chargeable without a covering vigência.
Risk: item 1 (billing records) and item 3 (entry API behavior).

## Specs
- S1: On create or move, if the contract is a retainer with a finite quota and the new date precedes an existing billed visit, the month must remain calculable afterwards.
- S2: If a later visit becomes an excess without a vigência covering it, reject the whole operation with `409 quota_shift_requires_rate`, naming the affected date and telling the operator to add a vigência or record the visit as unbilled.
- S3: No other behavior changes: hourly contracts, later-date insertions, closed months, idempotency and totals stay as they are.

## Tasks
- T1 [S1-S3] done — transactional validation in entries create and update; tests.

## Log
L1: User approved option 1: validate the quota shift before accepting an insertion that moves a later visit out of the quota.

L2: Implemented transactional validation in entries.js create and update: only for retainer contracts with a finite quota, when the new date precedes an existing billed visit, the month is checked after the write and the operation rolls back with 409 quota_shift_requires_rate naming the affected date. The UI translates the code. Tests: earlier insertion rejected with storage intact and summary still 200; earlier insertion accepted when a rate covers the shifted visit and the total is fee plus excess; hourly contracts and later insertions unchanged; moving a visit from another month into the quota shifts and is rejected with the original date preserved. 168/168 with Node 22.23.4.

L3: Verified end to end: 169/169 with Node 22.23.4, isolated Chromium reproduced the 409 with the affected date and saved the retry after adding a vigência, deployment healthy on https://rmasolucoes.duckdns.org, neighbors untouched, CI 46288241968 green on cc360a4. Native reviews approved; advisory left as later work: PDF truncates the contract id to eight characters.
