"""
ETF Compliance Dashboard - Backend API
Flask + SQLite backend for SEC N-Port filing automation
"""

import os
import csv
import io
import json
import uuid
from datetime import datetime, timezone
from functools import wraps

from flask import Flask, request, jsonify, g
from flask_cors import CORS
import sqlite3

app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": "*"}})
app.config["DATABASE"] = os.path.join(os.path.dirname(__file__), "etf_compliance.db")
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "dev-secret-key-change-in-prod")

# ─── Database Setup ───────────────────────────────────────────────────────────

def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(app.config["DATABASE"])
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA journal_mode=WAL")
        g.db.execute("PRAGMA foreign_keys=ON")
    return g.db


@app.teardown_appcontext
def close_db(exception):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    db = get_db()
    db.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            full_name TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('analyst', 'compliance_officer', 'admin')),
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS funds (
            id TEXT PRIMARY KEY,
            fund_name TEXT NOT NULL,
            ticker TEXT UNIQUE NOT NULL,
            cik TEXT NOT NULL,
            series_id TEXT NOT NULL,
            total_assets REAL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS holdings (
            id TEXT PRIMARY KEY,
            fund_id TEXT NOT NULL REFERENCES funds(id),
            filing_id TEXT REFERENCES filings(id),
            issuer_name TEXT NOT NULL,
            title_of_issue TEXT NOT NULL,
            cusip TEXT,
            lei TEXT,
            balance REAL NOT NULL,
            units TEXT NOT NULL,
            currency TEXT NOT NULL DEFAULT 'USD',
            value_usd REAL NOT NULL,
            percentage_of_nav REAL,
            asset_category TEXT NOT NULL,
            issuer_category TEXT,
            investment_country TEXT DEFAULT 'US',
            is_restricted TEXT DEFAULT 'N',
            fair_value_level TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS filings (
            id TEXT PRIMARY KEY,
            fund_id TEXT NOT NULL REFERENCES funds(id),
            filing_type TEXT NOT NULL DEFAULT 'N-PORT',
            reporting_period_end TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'draft'
                CHECK(status IN ('draft', 'validating', 'pending_review', 'approved', 'rejected', 'filed')),
            version INTEGER NOT NULL DEFAULT 1,
            total_holdings INTEGER DEFAULT 0,
            total_exceptions INTEGER DEFAULT 0,
            submitted_by TEXT REFERENCES users(id),
            reviewed_by TEXT REFERENCES users(id),
            review_comment TEXT,
            filed_at TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS exceptions (
            id TEXT PRIMARY KEY,
            filing_id TEXT NOT NULL REFERENCES filings(id),
            holding_id TEXT REFERENCES holdings(id),
            severity TEXT NOT NULL CHECK(severity IN ('error', 'warning', 'info')),
            rule_code TEXT NOT NULL,
            rule_description TEXT NOT NULL,
            field_name TEXT,
            field_value TEXT,
            expected_value TEXT,
            resolved INTEGER NOT NULL DEFAULT 0,
            resolved_by TEXT REFERENCES users(id),
            resolved_at TEXT,
            resolution_note TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS audit_log (
            id TEXT PRIMARY KEY,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            action TEXT NOT NULL,
            performed_by TEXT NOT NULL,
            details TEXT,
            ip_address TEXT,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_holdings_fund ON holdings(fund_id);
        CREATE INDEX IF NOT EXISTS idx_holdings_filing ON holdings(filing_id);
        CREATE INDEX IF NOT EXISTS idx_exceptions_filing ON exceptions(filing_id);
        CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity_type, entity_id);
        CREATE INDEX IF NOT EXISTS idx_filings_status ON filings(status);
    """)
    db.commit()


# ─── Helpers ──────────────────────────────────────────────────────────────────

def gen_id():
    return str(uuid.uuid4())[:12]


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def row_to_dict(row):
    if row is None:
        return None
    return dict(row)


def rows_to_list(rows):
    return [dict(r) for r in rows]


def log_audit(entity_type, entity_id, action, user_id, details=None):
    db = get_db()
    db.execute(
        "INSERT INTO audit_log (id, entity_type, entity_id, action, performed_by, details, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (gen_id(), entity_type, entity_id, action, user_id,
         json.dumps(details) if details else None,
         request.remote_addr, now_iso())
    )
    db.commit()


def get_current_user():
    """Simple user resolution from header (in prod, use JWT/OAuth)."""
    user_id = request.headers.get("X-User-Id", "user-admin")
    db = get_db()
    user = db.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    return row_to_dict(user)


# ─── N-Port Validation Rules ─────────────────────────────────────────────────

NPORT_RULES = [
    {
        "code": "NP-001",
        "description": "CUSIP must be exactly 9 characters",
        "field": "cusip",
        "check": lambda h: h.get("cusip") and len(str(h["cusip"]).strip()) == 9,
        "severity": "error",
        "expected": "9-character CUSIP identifier"
    },
    {
        "code": "NP-002",
        "description": "Value USD must be positive",
        "field": "value_usd",
        "check": lambda h: h.get("value_usd") is not None and float(h["value_usd"]) > 0,
        "severity": "error",
        "expected": "Positive USD value"
    },
    {
        "code": "NP-003",
        "description": "Balance must be non-negative",
        "field": "balance",
        "check": lambda h: h.get("balance") is not None and float(h["balance"]) >= 0,
        "severity": "error",
        "expected": "Non-negative balance"
    },
    {
        "code": "NP-004",
        "description": "Percentage of NAV must be between 0 and 100",
        "field": "percentage_of_nav",
        "check": lambda h: h.get("percentage_of_nav") is None or (0 <= float(h["percentage_of_nav"]) <= 100),
        "severity": "warning",
        "expected": "0-100%"
    },
    {
        "code": "NP-005",
        "description": "Asset category is required",
        "field": "asset_category",
        "check": lambda h: h.get("asset_category") and str(h["asset_category"]).strip() != "",
        "severity": "error",
        "expected": "Valid asset category (EC, DBT, EQT, etc.)"
    },
    {
        "code": "NP-006",
        "description": "Currency code must be 3 characters (ISO 4217)",
        "field": "currency",
        "check": lambda h: h.get("currency") and len(str(h["currency"]).strip()) == 3,
        "severity": "error",
        "expected": "3-letter ISO 4217 currency code"
    },
    {
        "code": "NP-007",
        "description": "Fair value level must be 1, 2, or 3",
        "field": "fair_value_level",
        "check": lambda h: h.get("fair_value_level") is None or str(h["fair_value_level"]) in ("1", "2", "3"),
        "severity": "warning",
        "expected": "1 (Quoted prices), 2 (Observable inputs), or 3 (Unobservable inputs)"
    },
    {
        "code": "NP-008",
        "description": "LEI must be exactly 20 characters when provided",
        "field": "lei",
        "check": lambda h: not h.get("lei") or len(str(h["lei"]).strip()) == 20,
        "severity": "warning",
        "expected": "20-character LEI or empty"
    },
    {
        "code": "NP-009",
        "description": "Investment country must be 2-letter ISO code",
        "field": "investment_country",
        "check": lambda h: h.get("investment_country") and len(str(h["investment_country"]).strip()) == 2,
        "severity": "warning",
        "expected": "2-letter ISO country code"
    },
    {
        "code": "NP-010",
        "description": "Issuer name is required and must not be empty",
        "field": "issuer_name",
        "check": lambda h: h.get("issuer_name") and str(h["issuer_name"]).strip() != "",
        "severity": "error",
        "expected": "Non-empty issuer name"
    },
]


def validate_holdings(holdings, filing_id):
    """Run all N-Port validation rules against holdings."""
    exceptions = []
    for h in holdings:
        for rule in NPORT_RULES:
            try:
                if not rule["check"](h):
                    exceptions.append({
                        "id": gen_id(),
                        "filing_id": filing_id,
                        "holding_id": h.get("id"),
                        "severity": rule["severity"],
                        "rule_code": rule["code"],
                        "rule_description": rule["description"],
                        "field_name": rule["field"],
                        "field_value": str(h.get(rule["field"], "")),
                        "expected_value": rule["expected"],
                        "resolved": 0,
                        "created_at": now_iso()
                    })
            except (ValueError, TypeError):
                exceptions.append({
                    "id": gen_id(),
                    "filing_id": filing_id,
                    "holding_id": h.get("id"),
                    "severity": "error",
                    "rule_code": rule["code"],
                    "rule_description": f"{rule['description']} - Invalid data type",
                    "field_name": rule["field"],
                    "field_value": str(h.get(rule["field"], "")),
                    "expected_value": rule["expected"],
                    "resolved": 0,
                    "created_at": now_iso()
                })
    return exceptions


# ─── API Routes: Dashboard ────────────────────────────────────────────────────

@app.route("/api/dashboard/stats", methods=["GET"])
def dashboard_stats():
    db = get_db()
    total_filings = db.execute("SELECT COUNT(*) as c FROM filings").fetchone()["c"]
    pending_review = db.execute("SELECT COUNT(*) as c FROM filings WHERE status = 'pending_review'").fetchone()["c"]
    approved = db.execute("SELECT COUNT(*) as c FROM filings WHERE status = 'approved'").fetchone()["c"]
    total_exceptions = db.execute("SELECT COUNT(*) as c FROM exceptions WHERE resolved = 0").fetchone()["c"]
    error_count = db.execute("SELECT COUNT(*) as c FROM exceptions WHERE severity = 'error' AND resolved = 0").fetchone()["c"]
    warning_count = db.execute("SELECT COUNT(*) as c FROM exceptions WHERE severity = 'warning' AND resolved = 0").fetchone()["c"]
    total_holdings = db.execute("SELECT COUNT(*) as c FROM holdings").fetchone()["c"]
    total_funds = db.execute("SELECT COUNT(*) as c FROM funds").fetchone()["c"]

    recent_activity = rows_to_list(db.execute(
        "SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 10"
    ).fetchall())

    filings_by_status = rows_to_list(db.execute(
        "SELECT status, COUNT(*) as count FROM filings GROUP BY status"
    ).fetchall())

    return jsonify({
        "total_filings": total_filings,
        "pending_review": pending_review,
        "approved": approved,
        "total_exceptions": total_exceptions,
        "error_count": error_count,
        "warning_count": warning_count,
        "total_holdings": total_holdings,
        "total_funds": total_funds,
        "recent_activity": recent_activity,
        "filings_by_status": filings_by_status
    })


# ─── API Routes: Funds ────────────────────────────────────────────────────────

@app.route("/api/funds", methods=["GET"])
def list_funds():
    db = get_db()
    funds = rows_to_list(db.execute("SELECT * FROM funds ORDER BY fund_name").fetchall())
    return jsonify(funds)


@app.route("/api/funds", methods=["POST"])
def create_fund():
    data = request.json
    fund_id = gen_id()
    db = get_db()
    db.execute(
        "INSERT INTO funds (id, fund_name, ticker, cik, series_id, total_assets, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (fund_id, data["fund_name"], data["ticker"], data["cik"], data["series_id"],
         data.get("total_assets", 0), now_iso())
    )
    db.commit()
    user = get_current_user()
    log_audit("fund", fund_id, "created", user["id"] if user else "system", {"fund_name": data["fund_name"]})
    return jsonify({"id": fund_id, "message": "Fund created"}), 201


# ─── API Routes: Holdings ─────────────────────────────────────────────────────

@app.route("/api/holdings", methods=["GET"])
def list_holdings():
    db = get_db()
    fund_id = request.args.get("fund_id")
    filing_id = request.args.get("filing_id")

    query = "SELECT h.*, f.fund_name, f.ticker FROM holdings h JOIN funds f ON h.fund_id = f.id"
    params = []

    if fund_id:
        query += " WHERE h.fund_id = ?"
        params.append(fund_id)
    if filing_id:
        query += " WHERE h.filing_id = ?" if not fund_id else " AND h.filing_id = ?"
        params.append(filing_id)

    query += " ORDER BY h.value_usd DESC"
    holdings = rows_to_list(db.execute(query, params).fetchall())
    return jsonify(holdings)


@app.route("/api/holdings/upload", methods=["POST"])
def upload_holdings():
    """Upload holdings from CSV file."""
    if "file" not in request.files:
        return jsonify({"error": "No file provided"}), 400

    file = request.files["file"]
    fund_id = request.form.get("fund_id")
    filing_id = request.form.get("filing_id")

    if not fund_id:
        return jsonify({"error": "fund_id is required"}), 400

    db = get_db()
    fund = db.execute("SELECT * FROM funds WHERE id = ?", (fund_id,)).fetchone()
    if not fund:
        return jsonify({"error": "Fund not found"}), 404

    stream = io.StringIO(file.stream.read().decode("utf-8-sig"))
    reader = csv.DictReader(stream)

    holdings = []
    for row in reader:
        holding_id = gen_id()
        holding = {
            "id": holding_id,
            "fund_id": fund_id,
            "filing_id": filing_id,
            "issuer_name": row.get("issuer_name", "").strip(),
            "title_of_issue": row.get("title_of_issue", "").strip(),
            "cusip": row.get("cusip", "").strip(),
            "lei": row.get("lei", "").strip() or None,
            "balance": float(row.get("balance", 0)),
            "units": row.get("units", "NS").strip(),
            "currency": row.get("currency", "USD").strip(),
            "value_usd": float(row.get("value_usd", 0)),
            "percentage_of_nav": float(row.get("percentage_of_nav", 0)) if row.get("percentage_of_nav") else None,
            "asset_category": row.get("asset_category", "").strip(),
            "issuer_category": row.get("issuer_category", "").strip() or None,
            "investment_country": row.get("investment_country", "US").strip(),
            "is_restricted": row.get("is_restricted", "N").strip(),
            "fair_value_level": row.get("fair_value_level", "").strip() or None,
        }
        holdings.append(holding)

        db.execute(
            """INSERT INTO holdings (id, fund_id, filing_id, issuer_name, title_of_issue, cusip, lei,
               balance, units, currency, value_usd, percentage_of_nav, asset_category, issuer_category,
               investment_country, is_restricted, fair_value_level, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (holding["id"], fund_id, filing_id, holding["issuer_name"], holding["title_of_issue"],
             holding["cusip"], holding["lei"], holding["balance"], holding["units"], holding["currency"],
             holding["value_usd"], holding["percentage_of_nav"], holding["asset_category"],
             holding["issuer_category"], holding["investment_country"], holding["is_restricted"],
             holding["fair_value_level"], now_iso(), now_iso())
        )

    db.commit()
    user = get_current_user()
    log_audit("holdings", fund_id, "csv_uploaded", user["id"] if user else "system",
              {"count": len(holdings), "fund_id": fund_id})

    return jsonify({"message": f"{len(holdings)} holdings uploaded", "count": len(holdings)}), 201


# ─── API Routes: Filings ──────────────────────────────────────────────────────

@app.route("/api/filings", methods=["GET"])
def list_filings():
    db = get_db()
    filings = rows_to_list(db.execute("""
        SELECT fi.*, f.fund_name, f.ticker,
               u1.full_name as submitted_by_name,
               u2.full_name as reviewed_by_name
        FROM filings fi
        JOIN funds f ON fi.fund_id = f.id
        LEFT JOIN users u1 ON fi.submitted_by = u1.id
        LEFT JOIN users u2 ON fi.reviewed_by = u2.id
        ORDER BY fi.created_at DESC
    """).fetchall())
    return jsonify(filings)


@app.route("/api/filings", methods=["POST"])
def create_filing():
    data = request.json
    filing_id = gen_id()
    user = get_current_user()
    db = get_db()

    db.execute(
        """INSERT INTO filings (id, fund_id, filing_type, reporting_period_end, status, version,
           submitted_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'draft', 1, ?, ?, ?)""",
        (filing_id, data["fund_id"], data.get("filing_type", "N-PORT"),
         data["reporting_period_end"], user["id"] if user else None, now_iso(), now_iso())
    )
    db.commit()

    log_audit("filing", filing_id, "created", user["id"] if user else "system",
              {"fund_id": data["fund_id"], "period": data["reporting_period_end"]})

    return jsonify({"id": filing_id, "message": "Filing created"}), 201


@app.route("/api/filings/<filing_id>", methods=["GET"])
def get_filing(filing_id):
    db = get_db()
    filing = row_to_dict(db.execute("""
        SELECT fi.*, f.fund_name, f.ticker, f.cik, f.series_id,
               u1.full_name as submitted_by_name,
               u2.full_name as reviewed_by_name
        FROM filings fi
        JOIN funds f ON fi.fund_id = f.id
        LEFT JOIN users u1 ON fi.submitted_by = u1.id
        LEFT JOIN users u2 ON fi.reviewed_by = u2.id
        WHERE fi.id = ?
    """, (filing_id,)).fetchone())

    if not filing:
        return jsonify({"error": "Filing not found"}), 404

    holdings = rows_to_list(db.execute(
        "SELECT * FROM holdings WHERE filing_id = ? ORDER BY value_usd DESC", (filing_id,)
    ).fetchall())

    exceptions = rows_to_list(db.execute(
        "SELECT * FROM exceptions WHERE filing_id = ? ORDER BY severity, created_at", (filing_id,)
    ).fetchall())

    filing["holdings"] = holdings
    filing["exceptions"] = exceptions
    return jsonify(filing)


@app.route("/api/filings/<filing_id>/validate", methods=["POST"])
def validate_filing(filing_id):
    """Run N-Port validation rules against all holdings in a filing."""
    db = get_db()
    filing = row_to_dict(db.execute("SELECT * FROM filings WHERE id = ?", (filing_id,)).fetchone())
    if not filing:
        return jsonify({"error": "Filing not found"}), 404

    # Update status
    db.execute("UPDATE filings SET status = 'validating', updated_at = ? WHERE id = ?",
               (now_iso(), filing_id))

    # Clear old exceptions
    db.execute("DELETE FROM exceptions WHERE filing_id = ?", (filing_id,))

    # Get holdings
    holdings = rows_to_list(db.execute(
        "SELECT * FROM holdings WHERE filing_id = ?", (filing_id,)
    ).fetchall())

    # Run validation
    exceptions = validate_holdings(holdings, filing_id)

    # Insert exceptions
    for exc in exceptions:
        db.execute(
            """INSERT INTO exceptions (id, filing_id, holding_id, severity, rule_code, rule_description,
               field_name, field_value, expected_value, resolved, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (exc["id"], exc["filing_id"], exc["holding_id"], exc["severity"], exc["rule_code"],
             exc["rule_description"], exc["field_name"], exc["field_value"], exc["expected_value"],
             exc["resolved"], exc["created_at"])
        )

    error_count = len([e for e in exceptions if e["severity"] == "error"])
    new_status = "pending_review" if error_count == 0 else "draft"

    db.execute(
        "UPDATE filings SET status = ?, total_holdings = ?, total_exceptions = ?, updated_at = ? WHERE id = ?",
        (new_status, len(holdings), len(exceptions), now_iso(), filing_id)
    )
    db.commit()

    user = get_current_user()
    log_audit("filing", filing_id, "validated", user["id"] if user else "system", {
        "total_holdings": len(holdings),
        "total_exceptions": len(exceptions),
        "errors": error_count,
        "status": new_status
    })

    return jsonify({
        "message": "Validation complete",
        "total_holdings": len(holdings),
        "total_exceptions": len(exceptions),
        "errors": error_count,
        "warnings": len(exceptions) - error_count,
        "status": new_status
    })


@app.route("/api/filings/<filing_id>/approve", methods=["PUT"])
def approve_filing(filing_id):
    db = get_db()
    user = get_current_user()

    if not user or user["role"] not in ("compliance_officer", "admin"):
        return jsonify({"error": "Only compliance officers can approve filings"}), 403

    filing = row_to_dict(db.execute("SELECT * FROM filings WHERE id = ?", (filing_id,)).fetchone())
    if not filing:
        return jsonify({"error": "Filing not found"}), 404
    if filing["status"] != "pending_review":
        return jsonify({"error": f"Filing must be in pending_review status, currently: {filing['status']}"}), 400

    # Check no unresolved errors
    errors = db.execute(
        "SELECT COUNT(*) as c FROM exceptions WHERE filing_id = ? AND severity = 'error' AND resolved = 0",
        (filing_id,)
    ).fetchone()["c"]

    if errors > 0:
        return jsonify({"error": f"{errors} unresolved errors remain. Resolve before approving."}), 400

    comment = request.json.get("comment", "") if request.json else ""
    db.execute(
        "UPDATE filings SET status = 'approved', reviewed_by = ?, review_comment = ?, updated_at = ? WHERE id = ?",
        (user["id"], comment, now_iso(), filing_id)
    )
    db.commit()

    log_audit("filing", filing_id, "approved", user["id"],
              {"comment": comment, "reviewed_by": user["full_name"]})

    return jsonify({"message": "Filing approved", "status": "approved"})


@app.route("/api/filings/<filing_id>/reject", methods=["PUT"])
def reject_filing(filing_id):
    db = get_db()
    user = get_current_user()

    if not user or user["role"] not in ("compliance_officer", "admin"):
        return jsonify({"error": "Only compliance officers can reject filings"}), 403

    filing = row_to_dict(db.execute("SELECT * FROM filings WHERE id = ?", (filing_id,)).fetchone())
    if not filing:
        return jsonify({"error": "Filing not found"}), 404

    comment = request.json.get("comment", "Rejected") if request.json else "Rejected"
    db.execute(
        "UPDATE filings SET status = 'rejected', reviewed_by = ?, review_comment = ?, updated_at = ? WHERE id = ?",
        (user["id"], comment, now_iso(), filing_id)
    )
    db.commit()

    log_audit("filing", filing_id, "rejected", user["id"],
              {"comment": comment, "reviewed_by": user["full_name"]})

    return jsonify({"message": "Filing rejected", "status": "rejected"})


@app.route("/api/filings/<filing_id>/file", methods=["PUT"])
def file_to_edgar(filing_id):
    """Mark filing as filed to SEC EDGAR (simulated)."""
    db = get_db()
    user = get_current_user()

    filing = row_to_dict(db.execute("SELECT * FROM filings WHERE id = ?", (filing_id,)).fetchone())
    if not filing:
        return jsonify({"error": "Filing not found"}), 404
    if filing["status"] != "approved":
        return jsonify({"error": "Filing must be approved before filing to EDGAR"}), 400

    db.execute(
        "UPDATE filings SET status = 'filed', filed_at = ?, updated_at = ? WHERE id = ?",
        (now_iso(), now_iso(), filing_id)
    )
    db.commit()

    log_audit("filing", filing_id, "filed_to_edgar", user["id"] if user else "system",
              {"filed_at": now_iso()})

    return jsonify({"message": "Filing submitted to EDGAR (simulated)", "status": "filed"})


# ─── API Routes: Exceptions ──────────────────────────────────────────────────

@app.route("/api/exceptions", methods=["GET"])
def list_exceptions():
    db = get_db()
    filing_id = request.args.get("filing_id")
    resolved = request.args.get("resolved")

    query = "SELECT e.*, h.issuer_name, h.cusip FROM exceptions e LEFT JOIN holdings h ON e.holding_id = h.id"
    conditions = []
    params = []

    if filing_id:
        conditions.append("e.filing_id = ?")
        params.append(filing_id)
    if resolved is not None:
        conditions.append("e.resolved = ?")
        params.append(int(resolved))

    if conditions:
        query += " WHERE " + " AND ".join(conditions)
    query += " ORDER BY CASE e.severity WHEN 'error' THEN 1 WHEN 'warning' THEN 2 ELSE 3 END, e.created_at"

    exceptions = rows_to_list(db.execute(query, params).fetchall())
    return jsonify(exceptions)


@app.route("/api/exceptions/<exception_id>/resolve", methods=["PUT"])
def resolve_exception(exception_id):
    db = get_db()
    user = get_current_user()
    data = request.json or {}

    db.execute(
        "UPDATE exceptions SET resolved = 1, resolved_by = ?, resolved_at = ?, resolution_note = ? WHERE id = ?",
        (user["id"] if user else "system", now_iso(), data.get("note", ""), exception_id)
    )
    db.commit()

    log_audit("exception", exception_id, "resolved", user["id"] if user else "system",
              {"note": data.get("note", "")})

    return jsonify({"message": "Exception resolved"})


# ─── API Routes: Audit Log ────────────────────────────────────────────────────

@app.route("/api/audit-log", methods=["GET"])
def list_audit_log():
    db = get_db()
    entity_type = request.args.get("entity_type")
    entity_id = request.args.get("entity_id")
    limit = int(request.args.get("limit", 50))

    query = "SELECT al.*, u.full_name as performer_name FROM audit_log al LEFT JOIN users u ON al.performed_by = u.id"
    conditions = []
    params = []

    if entity_type:
        conditions.append("al.entity_type = ?")
        params.append(entity_type)
    if entity_id:
        conditions.append("al.entity_id = ?")
        params.append(entity_id)

    if conditions:
        query += " WHERE " + " AND ".join(conditions)
    query += " ORDER BY al.created_at DESC LIMIT ?"
    params.append(limit)

    logs = rows_to_list(db.execute(query, params).fetchall())
    return jsonify(logs)


# ─── API Routes: Users ────────────────────────────────────────────────────────

@app.route("/api/users", methods=["GET"])
def list_users():
    db = get_db()
    users = rows_to_list(db.execute("SELECT * FROM users ORDER BY full_name").fetchall())
    return jsonify(users)


# ─── API Routes: Validation Rules Reference ──────────────────────────────────

@app.route("/api/rules", methods=["GET"])
def list_rules():
    rules = [{"code": r["code"], "description": r["description"],
              "field": r["field"], "severity": r["severity"],
              "expected": r["expected"]} for r in NPORT_RULES]
    return jsonify(rules)


# ─── Seed Data ────────────────────────────────────────────────────────────────

def seed_data():
    db = get_db()
    existing = db.execute("SELECT COUNT(*) as c FROM users").fetchone()["c"]
    if existing > 0:
        return

    # Users
    users = [
        ("user-admin", "admin", "Arul Michael Raja", "admin"),
        ("user-analyst", "analyst1", "Sarah Chen", "analyst"),
        ("user-compliance", "compliance1", "James Rodriguez", "compliance_officer"),
    ]
    for u in users:
        db.execute("INSERT INTO users (id, username, full_name, role, created_at) VALUES (?, ?, ?, ?, ?)",
                   (*u, now_iso()))

    # Funds
    funds = [
        ("fund-001", "Corgi Growth ETF", "CORG", "0001234567", "S000012345", 500000000),
        ("fund-002", "Corgi Tech Innovation ETF", "CTEC", "0001234567", "S000012346", 250000000),
        ("fund-003", "Corgi Dividend Value ETF", "CDIV", "0001234567", "S000012347", 750000000),
    ]
    for f in funds:
        db.execute("INSERT INTO funds (id, fund_name, ticker, cik, series_id, total_assets, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                   (*f, now_iso()))

    # Filing
    filing_id = "filing-001"
    db.execute(
        """INSERT INTO filings (id, fund_id, filing_type, reporting_period_end, status, version,
           total_holdings, submitted_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (filing_id, "fund-001", "N-PORT", "2025-12-31", "draft", 1, 15, "user-analyst", now_iso(), now_iso())
    )

    filing_id_2 = "filing-002"
    db.execute(
        """INSERT INTO filings (id, fund_id, filing_type, reporting_period_end, status, version,
           total_holdings, submitted_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (filing_id_2, "fund-002", "N-PORT", "2025-12-31", "pending_review", 1, 10, "user-analyst", now_iso(), now_iso())
    )

    filing_id_3 = "filing-003"
    db.execute(
        """INSERT INTO filings (id, fund_id, filing_type, reporting_period_end, status, version,
           total_holdings, submitted_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (filing_id_3, "fund-003", "N-PORT", "2025-09-30", "approved", 2, 20, "user-analyst", now_iso(), now_iso())
    )

    # Sample Holdings for filing-001 (mix of valid and invalid for demo)
    holdings_data = [
        ("Apple Inc", "Common Stock", "037833100", None, 50000, "SH", "USD", 12500000, 2.5, "EC", "CORP", "US", "N", "1"),
        ("Microsoft Corp", "Common Stock", "594918104", None, 30000, "SH", "USD", 12600000, 2.52, "EC", "CORP", "US", "N", "1"),
        ("Amazon.com Inc", "Common Stock", "023135106", None, 8000, "SH", "USD", 14400000, 2.88, "EC", "CORP", "US", "N", "1"),
        ("NVIDIA Corp", "Common Stock", "67066G104", None, 15000, "SH", "USD", 18000000, 3.6, "EC", "CORP", "US", "N", "1"),
        ("Alphabet Inc", "Class A", "02079K305", None, 20000, "SH", "USD", 3400000, 0.68, "EC", "CORP", "US", "N", "1"),
        ("Tesla Inc", "Common Stock", "88160R101", None, 25000, "SH", "USD", 6250000, 1.25, "EC", "CORP", "US", "N", "1"),
        ("JPMorgan Chase", "Common Stock", "46625H100", None, 40000, "SH", "USD", 8800000, 1.76, "EC", "FIN", "US", "N", "1"),
        ("US Treasury Bond", "2.5% 2030", "912810SZ", None, 10000000, "PA", "USD", 9800000, 1.96, "DBT", "USG", "US", "N", "1"),
        ("Invalid Corp", "Bad Stock", "123", None, -500, "SH", "USD", -25000, 150, "EC", "CORP", "US", "N", "4"),
        ("", "Missing Issuer", "111222333", None, 1000, "SH", "USD", 50000, 0.01, "", "CORP", "US", "N", "1"),
        ("Samsung Electronics", "GDR", "796050200", "988400LN8H9CQ20OCH75", 5000, "SH", "KRW", 2500000, 0.5, "EC", "CORP", "KR", "N", "2"),
        ("Bad LEI Company", "Preferred", "555666777", "SHORT_LEI", 2000, "SH", "USDX", 100000, 0.02, "EC", "CORP", "US", "N", "2"),
        ("Meta Platforms", "Class A", "30303M102", None, 12000, "SH", "USD", 7200000, 1.44, "EC", "CORP", "US", "N", "1"),
        ("Berkshire Hathaway", "Class B", "084670702", None, 18000, "SH", "USD", 7920000, 1.58, "EC", "FIN", "US", "N", "1"),
        ("UnitedHealth Group", "Common Stock", "91324P102", None, 10000, "SH", "USD", 5500000, 1.1, "EC", "CORP", "US", "N", "1"),
    ]

    for h in holdings_data:
        db.execute(
            """INSERT INTO holdings (id, fund_id, filing_id, issuer_name, title_of_issue, cusip, lei,
               balance, units, currency, value_usd, percentage_of_nav, asset_category, issuer_category,
               investment_country, is_restricted, fair_value_level, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (gen_id(), "fund-001", filing_id, *h, now_iso(), now_iso())
        )

    # Audit log entries
    log_entries = [
        ("filing", filing_id, "created", "user-analyst", {"fund": "Corgi Growth ETF"}),
        ("holdings", "fund-001", "csv_uploaded", "user-analyst", {"count": 15}),
        ("filing", filing_id_2, "created", "user-analyst", {"fund": "Corgi Tech Innovation ETF"}),
        ("filing", filing_id_2, "validated", "user-analyst", {"errors": 0, "warnings": 2}),
        ("filing", filing_id_3, "created", "user-analyst", {"fund": "Corgi Dividend Value ETF"}),
        ("filing", filing_id_3, "validated", "user-analyst", {"errors": 0, "warnings": 1}),
        ("filing", filing_id_3, "approved", "user-compliance", {"comment": "All checks passed"}),
    ]
    for entry in log_entries:
        db.execute(
            "INSERT INTO audit_log (id, entity_type, entity_id, action, performed_by, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (gen_id(), *entry[:4], json.dumps(entry[4]), now_iso())
        )

    db.commit()
    print("Database seeded with demo data.")


# ─── Init & Run ───────────────────────────────────────────────────────────────

with app.app_context():
    init_db()
    seed_data()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(debug=True, host="0.0.0.0", port=port)
