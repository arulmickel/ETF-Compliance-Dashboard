export interface DashboardStats {
  total_filings: number;
  pending_review: number;
  approved: number;
  total_exceptions: number;
  error_count: number;
  warning_count: number;
  total_holdings: number;
  total_funds: number;
  recent_activity: AuditEntry[];
  filings_by_status: { status: string; count: number }[];
}

export interface Fund {
  id: string;
  fund_name: string;
  ticker: string;
  cik: string;
  series_id: string;
  total_assets: number;
  created_at: string;
}

export interface Filing {
  id: string;
  fund_id: string;
  fund_name?: string;
  ticker?: string;
  cik?: string;
  series_id?: string;
  filing_type: string;
  reporting_period_end: string;
  status: 'draft' | 'validating' | 'pending_review' | 'approved' | 'rejected' | 'filed';
  version: number;
  total_holdings: number;
  total_exceptions: number;
  submitted_by: string | null;
  submitted_by_name?: string;
  reviewed_by: string | null;
  reviewed_by_name?: string;
  review_comment: string | null;
  filed_at: string | null;
  created_at: string;
  updated_at: string;
  holdings?: Holding[];
  exceptions?: Exception[];
}

export interface Holding {
  id: string;
  fund_id: string;
  filing_id: string | null;
  fund_name?: string;
  ticker?: string;
  issuer_name: string;
  title_of_issue: string;
  cusip: string;
  lei: string | null;
  balance: number;
  units: string;
  currency: string;
  value_usd: number;
  percentage_of_nav: number | null;
  asset_category: string;
  issuer_category: string | null;
  investment_country: string;
  is_restricted: string;
  fair_value_level: string | null;
  created_at: string;
  updated_at: string;
}

export interface Exception {
  id: string;
  filing_id: string;
  holding_id: string | null;
  issuer_name?: string;
  cusip?: string;
  severity: 'error' | 'warning' | 'info';
  rule_code: string;
  rule_description: string;
  field_name: string;
  field_value: string;
  expected_value: string;
  resolved: number;
  resolved_by: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
  created_at: string;
}

export interface AuditEntry {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  performed_by: string;
  performer_name?: string;
  details: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface ValidationResult {
  message: string;
  total_holdings: number;
  total_exceptions: number;
  errors: number;
  warnings: number;
  status: string;
}
