# DECISIONS.md — Ambiguities Resolved

## SAP Source

**Which SAP export mechanism to use?**
Chose flat-file CSV (analogous to SAP's MM60 or MB51 transaction export), not IDoc or OData.

*Why:* IDoc is an EDI integration format — it requires SAP Basis config and middleware. OData is useful for live API pulls but adds OAuth complexity. In practice, sustainability leads export MB51 (material movements) or ME2M (purchase orders) as flat files and email them or drop them in a shared folder. That's the realistic handoff for an enterprise client onboarding. We chose the most common real-world shape.

**German vs English column headers?**
Both handled via a translation map in `parsers.py`. SAP's language setting is per-user, not per-system, so the same export template can produce German or English headers depending on who ran it. The parser maps both to internal keys.

*What I'd ask the PM:* Is this client's SAP configured with a single language code, or do different plants have different SY-LANGU settings? That would let us narrow the header set.

**Which materials to treat as Scope 1 fuel?**
Included: DIESEL, PETROL, NATURAL_GAS, LPG, FUEL_OIL, HFO, LNG.
Excluded: procurement of goods, raw materials, electricity purchased via SAP (goes through utility source).

*Why:* The assignment says "fuel and procurement." Procurement in a full implementation would cover Scope 3 Category 1 (purchased goods and services), which requires spend-based or quantity-based emission factors per material. That's a separate data problem. I scoped this down to direct fuel combustion (Scope 1) and noted the gap.

**Date format handling?**
SAP outputs dates as DD.MM.YYYY in German locale, YYYY-MM-DD in English. The parser tries both plus MM/DD/YYYY and YYYYMMDD. Any unrecognised format flags the row as an error rather than silently using a wrong date — a wrong date in carbon accounting corrupts reporting periods.

---

## Utility Source

**Portal CSV vs PDF bill vs API?**
Chose portal CSV export.

*Why:* PDF parsing is fragile — layout changes break regex/pdfplumber extraction immediately. An API would be ideal (Green Button API is the US standard, some UK utilities offer it) but requires OAuth setup per utility per client. In practice, facilities managers log into their utility portal (PG&E, National Grid, etc.) and download a CSV. That's the realistic shape for an onboarding flow.

**Billing period misalignment?**
Utility bills don't align to calendar months. A "March" bill might cover Feb 18 – Mar 19. We store both `billing_start` and `billing_end` in the notes field, and use `billing_start` as the `activity_date`. This is a known approximation — full allocation across days would require splitting records, which adds complexity with no audit benefit at this stage.

*What I'd ask the PM:* Does the client need monthly calendar alignment for their reporting period, or is billing-period granularity acceptable? If monthly, we'd need to pro-rate kWh across days.

**Unit normalisation?**
All electricity normalised to kWh. MWh and GWh converted via multiplier. The unit is detected from the column name (usage_kwh, usage_mwh) or a unit column. This handles the most common utility portal formats.

---

## Travel Source

**Concur vs Navan vs other?**
The parser targets a generic CSV shape that both Concur and Navan can export, rather than their specific API formats.

*Why:* Concur's API requires OAuth and a partner key. Navan's is similar. The realistic onboarding flow is: client exports a travel report as CSV from their platform. Both export similar shapes (trip ID, traveler, type, route, date, class). We built against that common shape.

**Airport distance calculation?**
Distances are not given in travel exports — only airport codes. We built a lookup table of 20 major airports (BOM, DEL, LHR, JFK, DXB, SIN, FRA, CDG, ORD, LAX, HKG, NRT, SYD, MEL, BLR, HYD, MAA, CCU, BKK, KUL, MUC, AMS, YYZ, GRU). For known pairs, haversine great-circle distance is calculated. For unknown airport codes, the row is flagged as an error.

*What I'd ask the PM:* What percentage of this client's travel involves airports outside the lookup table? If >10%, we'd want to integrate an airport coordinates API (OurAirports dataset is free).

**Radiative forcing multiplier?**
Applied 1.9× multiplier to flight emission calculations (DEFRA/IPCC recommendation for non-CO2 warming effects at altitude). This is contested — some frameworks exclude it. We applied it and noted it in the record's `notes` field so analysts can see the factor used.

**Hotel emission factor?**
Used 20.6 kg CO2e/room-night, the DEFRA 2023 global average for hotels. This ignores hotel star rating and location. A production system would use region- and category-specific factors.

---

## General Architecture

**SQLite for local, Postgres for production?**
`dj-database-url` detects the DATABASE_URL env var. If absent, falls back to SQLite. This means local development requires zero setup, and Render/Railway deployment with a Postgres add-on works with one env var.

**No authentication in this build?**
See TRADEOFFS.md. Short version: the reviewer field is a plain text input, not a real user. This was a deliberate cut.

**Pagination?**
API is paginated at 50 records per page via DRF's `PageNumberPagination`. The frontend implements next/prev paging. Without this, a client with 50,000 rows would break the browser.

**Bulk approve?**
The `POST /api/records/bulk_approve/` endpoint takes a list of UUIDs. An analyst can select all pending rows and approve them in one click. This is the most common workflow: review a batch, spot-check a few rows, approve the rest.
