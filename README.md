# Breathe ESG — Emissions Data Ingestion Platform

A Django REST + React prototype for ingesting, normalising, and reviewing corporate emissions data from three source types: SAP (fuel/procurement), utility portals (electricity), and corporate travel platforms.

## Live Demo

> Add your deployed URL here after deployment.

**Login:** No auth in this build (see TRADEOFFS.md)  
**Demo tenant:** ACME Corporation (auto-created on first run)

---

## Local Setup

### Backend

```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py seed        # creates demo tenant + sample data
python manage.py runserver   # runs on :8000
```

### Frontend

```bash
cd frontend
cp .env.example .env         # set VITE_API_URL=http://localhost:8000/api
npm install
npm run dev                  # runs on :5173
```

---




## Project Structure

```
breathe-esg/
├── backend/
│   ├── config/          # Django settings, URLs, WSGI
│   ├── ingestion/       # Models, views, serializers, parsers
│   │   ├── models.py    # Tenant, IngestionBatch, EmissionRecord, AuditLog
│   │   ├── parsers.py   # SAP, utility, travel CSV parsers
│   │   ├── views.py     # REST API views
│   │   └── management/commands/seed.py
│   ├── requirements.txt
│   └── Procfile
├── frontend/
│   └── src/
│       ├── pages/       # Dashboard, Upload, Records, Batches, Tenants
│       ├── components/  # Sidebar
│       └── api.js       # Axios API client
├── render.yaml          # One-click Render deployment
├── MODEL.md             # Data model documentation
├── DECISIONS.md         # Every design decision explained
├── TRADEOFFS.md         # What was deliberately not built
└── SOURCES.md           # Real-world format research
```

---

## API Endpoints

| Method | URL | Description |
|---|---|---|
| GET | `/api/tenants/` | List tenants |
| POST | `/api/tenants/` | Create tenant |
| POST | `/api/upload/` | Upload & parse CSV file |
| GET | `/api/records/` | List emission records (filterable) |
| POST | `/api/records/{id}/approve/` | Approve a record |
| POST | `/api/records/{id}/reject/` | Reject a record |
| POST | `/api/records/bulk_approve/` | Bulk approve by ID list |
| GET | `/api/batches/` | List ingestion batches |
| GET | `/api/stats/` | Dashboard summary stats |
| GET | `/api/audit-logs/` | Audit trail |
| GET | `/admin/` | Django admin (admin / admin123) |

## Sample CSV Files

Download from the Upload page in the app, or find in `backend/ingestion/management/commands/seed.py`.
