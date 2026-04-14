# ETF Compliance Dashboard

A full-stack demo application automating SEC N-Port filing workflows with audit-ready logging, data validation pipelines, and permissioned approval queues.

**Tech Stack:** Python/Flask + React/TypeScript + Tailwind CSS + SQLite + AWS-ready

## Features

- **Filing Management** — Create, validate, approve/reject, and simulate SEC EDGAR submissions for N-Port filings
- **Automated Data Validation** — 10 built-in SEC N-Port validation rules (CUSIP format, value ranges, required fields, LEI format, etc.)
- **Exception Queue** — Severity-based exception tracking (error/warning/info) with resolve workflow
- **Permissioned Approval Workflow** — Role-based access (analyst, compliance officer, admin) with approval/rejection and evidence capture
- **Audit Trail** — Complete logging of every action: who did what, when, and why
- **Holdings Management** — CSV upload, fund-level views, and per-filing breakdowns
- **Dashboard** — Real-time stats, filing status breakdown, and recent activity feed

## Quick Start

### 1. Backend (Flask API)

```bash
cd backend
python -m venv venv
source venv/bin/activate   # On Windows: venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Backend runs at `http://localhost:5000`. Database auto-seeds with demo data on first run.

### 2. Frontend (React/TypeScript)

```bash
cd frontend
npm install
npm run dev
```

Frontend runs at `http://localhost:3000` with API proxy to Flask backend.

## Demo Workflow

1. **Dashboard** — View overall filing status, exception counts, and recent activity
2. **Filings → View "Corgi Growth ETF"** — See the draft filing with 15 holdings (some intentionally invalid)
3. **Click "Run Validation"** — Triggers N-Port validation rules against all holdings. Exceptions appear.
4. **Review Exceptions** — See errors (invalid CUSIP, negative values, missing fields) and warnings (bad LEI, invalid fair value level)
5. **Resolve Exceptions** — Click "Resolve" on each exception after review
6. **Approve Filing** — Once all errors are resolved, the filing moves to `pending_review`. Add a comment and approve.
7. **Submit to EDGAR** — Simulate filing submission to SEC EDGAR
8. **Audit Trail** — Every action is logged with user, timestamp, and details

## N-Port Validation Rules

| Code | Rule | Severity |
|------|------|----------|
| NP-001 | CUSIP must be exactly 9 characters | Error |
| NP-002 | Value USD must be positive | Error |
| NP-003 | Balance must be non-negative | Error |
| NP-004 | Percentage of NAV must be between 0-100 | Warning |
| NP-005 | Asset category is required | Error |
| NP-006 | Currency code must be 3 characters (ISO 4217) | Error |
| NP-007 | Fair value level must be 1, 2, or 3 | Warning |
| NP-008 | LEI must be exactly 20 characters when provided | Warning |
| NP-009 | Investment country must be 2-letter ISO code | Warning |
| NP-010 | Issuer name is required | Error |

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/dashboard/stats` | Dashboard statistics |
| GET | `/api/funds` | List all funds |
| GET | `/api/filings` | List all filings |
| POST | `/api/filings` | Create new filing |
| GET | `/api/filings/:id` | Filing detail with holdings & exceptions |
| POST | `/api/filings/:id/validate` | Run N-Port validation |
| PUT | `/api/filings/:id/approve` | Approve filing (compliance officer) |
| PUT | `/api/filings/:id/reject` | Reject filing (compliance officer) |
| PUT | `/api/filings/:id/file` | Submit to EDGAR (simulated) |
| GET | `/api/holdings` | List holdings (filterable by fund/filing) |
| POST | `/api/holdings/upload` | Upload holdings CSV |
| GET | `/api/exceptions` | List exceptions (filterable) |
| PUT | `/api/exceptions/:id/resolve` | Resolve an exception |
| GET | `/api/audit-log` | Full audit trail |
| GET | `/api/rules` | List validation rules |

## CSV Upload Format

Use `sample_holdings.csv` in the backend directory as a template:

```csv
issuer_name,title_of_issue,cusip,lei,balance,units,currency,value_usd,percentage_of_nav,asset_category,issuer_category,investment_country,is_restricted,fair_value_level
Apple Inc,Common Stock,037833100,,50000,SH,USD,12500000,2.5,EC,CORP,US,N,1
```

## Deployment to AWS

### EC2 (Simple)
```bash
# On EC2 instance
git clone <your-repo>
cd etf-compliance-dashboard/backend
pip install -r requirements.txt
gunicorn -w 4 -b 0.0.0.0:5000 app:app

# Build frontend and serve via Nginx
cd ../frontend
npm run build
# Copy dist/ to Nginx root
```

### Docker
```bash
docker-compose up --build
```

## Project Structure

```
etf-compliance-dashboard/
├── backend/
│   ├── app.py                 # Flask API (models, routes, validators, seed data)
│   ├── requirements.txt       # Python dependencies
│   └── sample_holdings.csv    # Sample CSV for upload demo
├── frontend/
│   ├── src/
│   │   ├── App.tsx           # Main React app with all pages
│   │   ├── main.tsx          # Entry point
│   │   ├── index.css         # Tailwind imports
│   │   ├── types/index.ts    # TypeScript interfaces
│   │   └── utils/api.ts      # API client
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── tailwind.config.js
│   └── postcss.config.js
├── docker-compose.yml
├── Dockerfile
└── README.md
```

## Author

**Arul Michael Antony Felix Raja**
- GitHub: [github.com/arulmickel](https://github.com/arulmickel)
- LinkedIn: [linkedin.com/in/arulmickel](https://linkedin.com/in/arulmickel)
- Portfolio: [arulmickel.github.io/portfolio-/](https://arulmickel.github.io/portfolio-/)
