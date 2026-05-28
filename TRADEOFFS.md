# TRADEOFFS.md — Three Things Deliberately Not Built

## 1. User Authentication & Role-Based Access

**What's missing:** There is no login system. The `reviewed_by` field is a plain text string, not a FK to a User model. Any visitor to the deployed URL can approve records, upload files, or view all tenant data.

**Why I cut it:** Implementing auth properly — Django's auth system, JWT tokens, the React login flow, password reset, session management — would consume roughly one full day. That's 25% of the sprint on infrastructure that doesn't demonstrate understanding of the core problem (data ingestion, normalisation, review workflow). The data model *is* designed for auth: `reviewed_by` is already on every record and audit log, so adding real users is a model change, not a model redesign.

**What a production build needs:** At minimum, Django's built-in auth with DRF's TokenAuthentication. Ideally: tenant-scoped roles (Analyst can review, Auditor is read-only, Admin can create tenants), SSO via the client's identity provider (most enterprise clients have Okta or Azure AD), and per-tenant API keys for programmatic ingestion.

**Tradeoff accepted:** Demo security over production security. The live URL is public. This is explicitly a prototype.

---

## 2. Emission Factor Versioning

**What's missing:** The emission factors used in travel calculations (cabin EFs, hotel EFs, ground transport EFs) are hardcoded constants in `parsers.py`. There is no `EmissionFactor` model, no version history, no way to restate historical data when factors are updated.

**Why I cut it:** Emission factor management is a deep problem. DEFRA updates its conversion factors annually. The GHG Protocol allows methodology changes. A production system needs: an `EmissionFactor` table (factor, unit, source, valid_from, valid_to), a link from each `EmissionRecord` to the factor used at ingestion, and a "restate" workflow that re-calculates CO2e when factors are updated. Building this correctly would dominate the sprint.

**What a production build needs:** An `EmissionFactor` model with temporal validity. The `EmissionRecord` should FK to the specific factor version used, so auditors can reproduce the calculation years later. A restatement job that re-applies updated factors and marks affected records for re-review.

**Tradeoff accepted:** The `notes` field on each record stores the factor and multiplier used (e.g. "EF: 0.255 kg/km × 1.9 RF"), which gives auditors enough information to verify the calculation manually. It's not queryable or restatable, but it's transparent.

---

## 3. Real-time Ingestion Status & Background Processing

**What's missing:** File parsing happens synchronously in the upload request. A 50,000-row SAP export would timeout the HTTP request. There is no job queue, no progress indicator, no "ingestion in progress" state that updates in real time.

**Why I cut it:** Adding Celery (or Django-Q or similar) for background task processing, plus a Redis broker, plus WebSocket or polling for status updates, is a significant infrastructure addition. It also complicates deployment (Render would need a worker dyno in addition to the web dyno). For the prototype with sample files of 10–20 rows, synchronous processing is invisible.

**What a production build needs:** The `IngestionBatch.status` field is already designed for async — it has `processing`, `done`, `failed` states. The upload endpoint should enqueue a Celery task and return the batch ID immediately. The frontend polls `GET /api/batches/{id}/` until status is `done`. For very large files, the parser should chunk rows in batches of 500 and commit incrementally, so a parse error on row 48,000 doesn't roll back the first 47,999.

**Tradeoff accepted:** Synchronous processing works for the demo data sizes. The architecture is already structured to make this swap — the parse logic is in `parsers.py` independent of the view, so moving it to a background task requires changing one function call in `views.py`.
