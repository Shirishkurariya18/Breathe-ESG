# MODEL.md — Data Model & Design Decisions

## Overview

The data model is built around four core concerns:
1. **Multi-tenancy** — one deployment serves multiple client companies
2. **Source-of-truth tracking** — every record knows exactly where it came from
3. **Scope 1/2/3 categorisation** — GHG Protocol alignment baked in at the row level
4. **Audit trail** — immutable log of every review action before records reach auditors

---

## Entity Relationship

```
Tenant (1) ──< IngestionBatch (1) ──< EmissionRecord (1) ──< AuditLog
```

---

## Tables

### `Tenant`
| Field | Type | Notes |
|---|---|---|
| id | UUID PK | Non-sequential — safe for multi-tenant URLs |
| name | CharField | Display name |
| slug | SlugField (unique) | URL-safe identifier |
| created_at | DateTimeField | |

**Why UUID primary keys?** Sequential integer PKs leak row counts and allow enumeration attacks across tenants. UUIDs prevent this at zero cost.

---

### `IngestionBatch`
| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| tenant | FK → Tenant | Enforces data isolation |
| source_type | CharField | `sap` / `utility` / `travel` |
| filename | CharField | Original filename for auditability |
| uploaded_at | DateTimeField | Auto-set on creation |
| uploaded_by | CharField | Analyst name — no auth system yet (see TRADEOFFS.md) |
| status | CharField | `processing` / `done` / `failed` |
| total_rows | IntegerField | |
| parsed_rows | IntegerField | Successfully normalised |
| failed_rows | IntegerField | Parse errors |
| error_message | TextField | Top-level failure detail if status=failed |

**Why track row counts on the batch?** Analysts need a quick sanity check: "I uploaded 500 rows from SAP, why do I only see 480?" The batch summary answers that without querying individual records.

---

### `EmissionRecord` — the core table
| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| tenant | FK → Tenant | Redundant with batch→tenant, but enables direct queries without joins |
| batch | FK → IngestionBatch | Source-of-truth: which upload produced this row |
| scope | CharField | `1`, `2`, or `3` — GHG Protocol scope |
| category | CharField | e.g. `diesel`, `electricity`, `flight_economy`, `hotel` |
| activity_date | DateField | The date of the activity (not the upload date) |
| quantity | DecimalField(18,4) | **Always in normalised unit** |
| unit | CharField | Normalised: `L`, `kWh`, `kg CO2e`, `km` |
| quantity_original | DecimalField(18,4) | Raw value before conversion (nullable) |
| unit_original | CharField | Raw unit from source (e.g. `GAL`, `MWH`, `M3`) |
| raw_data | JSONField | Verbatim source row — immutable source of truth |
| source_row_number | IntegerField | Line number in original file |
| facility_or_cost_center | CharField | Plant code / meter ID / traveler ID |
| notes | TextField | Conversion notes, billing period info, emission factor used |
| is_edited | BooleanField | Was this record manually corrected after ingestion? |
| edit_reason | TextField | Required if is_edited=True |
| status | CharField | `pending` / `approved` / `rejected` / `suspicious` |
| reviewed_by | CharField | Analyst who approved/rejected |
| reviewed_at | DateTimeField | Nullable — null means not yet reviewed |
| review_notes | TextField | Optional analyst comment |
| created_at | DateTimeField | |
| updated_at | DateTimeField | Auto-updated |

#### Key design decisions

**Why store `raw_data` as JSON?** The raw row is the immutable ground truth. If our parser has a bug, we can re-parse from raw_data without re-uploading the file. Auditors can also see exactly what came in from the source.

**Why two quantity fields?** `quantity` is always in the normalised unit (litres, kWh, kg CO2e). `quantity_original` + `unit_original` preserve the source value. This means: (a) analysts can spot conversion errors, (b) we can re-normalise if emission factors change, (c) auditors can verify our unit conversions.

**Why `scope` on the record, not inferred from source_type?** SAP can contain Scope 1 (fuel combustion) and potentially Scope 3 (purchased goods) data. Tying scope to source_type would be wrong. Scope is a property of the activity, not the system it came from.

**Why `activity_date` not `upload_date`?** Carbon accounting is calendar-year based. A bill uploaded in April for electricity consumed in March must be dated March. Using upload date would corrupt reporting periods.

**Why `suspicious` as a first-class status?** The parser flags statistical outliers (e.g. a fuel quantity 50× the median) automatically. This surfaces them for analyst review without blocking other records. An analyst can promote them to `approved` or `rejected`.

---

### `AuditLog`
| Field | Type | Notes |
|---|---|---|
| id | UUID PK | |
| record | FK → EmissionRecord | |
| action | CharField | `approved`, `rejected`, `bulk_approved`, `edited` |
| actor | CharField | Analyst name |
| timestamp | DateTimeField | Auto-set |
| before | JSONField | State snapshot before action |
| after | JSONField | State snapshot after action |
| notes | TextField | Optional reason |

**Why immutable snapshots (before/after)?** Storing diffs is brittle. Full snapshots mean any auditor can reconstruct exactly what changed and when, even if the record was subsequently edited again.

---

## Scope Classification Logic

| Source | Default Scope | Rationale |
|---|---|---|
| SAP fuel/procurement | 1 | Direct combustion by the reporting entity |
| Utility electricity | 2 | Indirect emissions from purchased electricity |
| Corporate travel | 3 | Scope 3 Category 6 (business travel) |

Travel emissions are calculated at ingestion using:
- **Flights**: Great-circle distance (haversine from airport lat/lon) × cabin class emission factor × 1.9 radiative forcing multiplier
- **Hotels**: 20.6 kg CO2e / room-night (DEFRA global average)
- **Ground**: 0.21 kg CO2e / km (taxi/rental average, DEFRA)

Scope 1 and 2 records store the activity quantity (litres, kWh) because CO2e conversion depends on grid emission factors that change annually. The conversion happens at reporting time, not ingestion.

---

## Multi-tenancy Approach

All queryable models carry a `tenant` FK. Every API view filters by `?tenant=<uuid>`. The Django admin is restricted to superusers. This is application-level tenancy (shared schema), not database-level row security.

**Why not row-level security?** For a 4-day prototype with SQLite fallback, application-level filtering is the pragmatic choice. Production deployment with Postgres could add RLS as a defence-in-depth layer.

---

## What this model does NOT handle (yet)

See TRADEOFFS.md for deliberate omissions: user authentication, emission factor versioning, multi-year period management.
