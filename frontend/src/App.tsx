import { useState, useEffect, useCallback } from 'react';
import { api } from './utils/api';
import type { DashboardStats, Filing, Holding, Exception, AuditEntry } from './types';
import {
  LayoutDashboard, FileText, Database, AlertTriangle, ClipboardList,
  CheckCircle2, XCircle, Clock, Send, RefreshCw, Upload, ChevronRight,
  Shield, Activity, TrendingUp, AlertOctagon, Info, Eye
} from 'lucide-react';

type Page = 'dashboard' | 'filings' | 'holdings' | 'exceptions' | 'audit' | 'filing-detail';

// ─── Status Badge ────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    draft: 'bg-slate-100 text-slate-700',
    validating: 'bg-yellow-100 text-yellow-800',
    pending_review: 'bg-amber-100 text-amber-800',
    approved: 'bg-emerald-100 text-emerald-800',
    rejected: 'bg-red-100 text-red-800',
    filed: 'bg-blue-100 text-blue-800',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${styles[status] || 'bg-gray-100 text-gray-700'}`}>
      {status.replace('_', ' ').toUpperCase()}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: string }) {
  const styles: Record<string, string> = {
    error: 'bg-red-100 text-red-800',
    warning: 'bg-amber-100 text-amber-800',
    info: 'bg-blue-100 text-blue-800',
  };
  const icons: Record<string, React.ReactNode> = {
    error: <AlertOctagon size={12} />,
    warning: <AlertTriangle size={12} />,
    info: <Info size={12} />,
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${styles[severity]}`}>
      {icons[severity]} {severity.toUpperCase()}
    </span>
  );
}

// ─── Stat Card ───────────────────────────────────────────────────────────────

function StatCard({ label, value, icon, color }: { label: string; value: number | string; icon: React.ReactNode; color: string }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 hover:shadow-md transition-shadow">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="text-2xl font-bold mt-1 text-slate-900">{value}</p>
        </div>
        <div className={`w-11 h-11 rounded-lg flex items-center justify-center ${color}`}>
          {icon}
        </div>
      </div>
    </div>
  );
}

// ─── Dashboard Page ──────────────────────────────────────────────────────────

function DashboardPage({ onNavigate }: { onNavigate: (page: Page) => void }) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getStats().then(setStats).finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;
  if (!stats) return <div>Failed to load dashboard</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="text-slate-500 mt-1">ETF compliance overview and filing status</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Filings" value={stats.total_filings} icon={<FileText size={20} className="text-white" />} color="bg-brand-600" />
        <StatCard label="Pending Review" value={stats.pending_review} icon={<Clock size={20} className="text-white" />} color="bg-amber-500" />
        <StatCard label="Approved" value={stats.approved} icon={<CheckCircle2 size={20} className="text-white" />} color="bg-emerald-500" />
        <StatCard label="Open Exceptions" value={stats.total_exceptions} icon={<AlertTriangle size={20} className="text-white" />} color="bg-red-500" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Total Holdings" value={stats.total_holdings} icon={<Database size={18} className="text-white" />} color="bg-indigo-500" />
        <StatCard label="Active Funds" value={stats.total_funds} icon={<TrendingUp size={18} className="text-white" />} color="bg-violet-500" />
        <StatCard label="Unresolved Errors" value={stats.error_count} icon={<AlertOctagon size={18} className="text-white" />} color="bg-rose-500" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Filing Status Breakdown */}
        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <h2 className="text-lg font-semibold mb-4 text-slate-900">Filing Status Breakdown</h2>
          <div className="space-y-3">
            {stats.filings_by_status.map((s) => (
              <div key={s.status} className="flex items-center justify-between">
                <StatusBadge status={s.status} />
                <span className="text-sm font-bold text-slate-700">{s.count}</span>
              </div>
            ))}
            {stats.filings_by_status.length === 0 && (
              <p className="text-sm text-slate-400">No filings yet</p>
            )}
          </div>
        </div>

        {/* Recent Activity */}
        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-slate-900">Recent Activity</h2>
            <button onClick={() => onNavigate('audit')} className="text-sm text-brand-600 hover:text-brand-700 font-medium">
              View all →
            </button>
          </div>
          <div className="space-y-3">
            {stats.recent_activity.slice(0, 6).map((a) => (
              <div key={a.id} className="flex items-start gap-3 text-sm">
                <Activity size={14} className="text-slate-400 mt-0.5 shrink-0" />
                <div>
                  <span className="font-medium text-slate-700">{a.action}</span>
                  <span className="text-slate-400"> on {a.entity_type} </span>
                  <span className="text-slate-500 font-mono text-xs">{a.entity_id}</span>
                  <p className="text-xs text-slate-400 mt-0.5">{new Date(a.created_at).toLocaleString()}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Filings Page ────────────────────────────────────────────────────────────

function FilingsPage({ onSelectFiling }: { onSelectFiling: (id: string) => void }) {
  const [filings, setFilings] = useState<Filing[]>([]);
  const [loading, setLoading] = useState(true);

  const loadFilings = useCallback(() => {
    setLoading(true);
    api.getFilings().then(setFilings).finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadFilings(); }, [loadFilings]);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">N-Port Filings</h1>
          <p className="text-slate-500 mt-1">Manage SEC N-Port filing submissions</p>
        </div>
        <button onClick={loadFilings} className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50">
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Fund</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Period</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Status</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Holdings</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Exceptions</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Submitted By</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filings.map((f) => (
              <tr key={f.id} className="border-b border-slate-100 hover:bg-slate-50/50 transition-colors">
                <td className="px-5 py-3.5">
                  <div className="font-semibold text-slate-900">{f.fund_name}</div>
                  <div className="text-xs text-slate-400 font-mono">{f.ticker}</div>
                </td>
                <td className="px-5 py-3.5 text-slate-600">{f.reporting_period_end}</td>
                <td className="px-5 py-3.5"><StatusBadge status={f.status} /></td>
                <td className="px-5 py-3.5 text-slate-600">{f.total_holdings}</td>
                <td className="px-5 py-3.5 text-slate-600">{f.total_exceptions}</td>
                <td className="px-5 py-3.5 text-slate-500">{f.submitted_by_name || '—'}</td>
                <td className="px-5 py-3.5">
                  <button onClick={() => onSelectFiling(f.id)} className="flex items-center gap-1 text-brand-600 hover:text-brand-700 font-medium text-sm">
                    <Eye size={14} /> View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Filing Detail Page ──────────────────────────────────────────────────────

function FilingDetailPage({ filingId, onBack }: { filingId: string; onBack: () => void }) {
  const [filing, setFiling] = useState<Filing | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [comment, setComment] = useState('');
  const [message, setMessage] = useState('');

  const loadFiling = useCallback(() => {
    setLoading(true);
    api.getFiling(filingId).then(setFiling).finally(() => setLoading(false));
  }, [filingId]);

  useEffect(() => { loadFiling(); }, [loadFiling]);

  const handleAction = async (action: string) => {
    setActionLoading(true);
    setMessage('');
    try {
      let result;
      switch (action) {
        case 'validate':
          result = await api.validateFiling(filingId);
          setMessage(`Validation complete: ${result.errors} errors, ${result.warnings} warnings`);
          break;
        case 'approve':
          result = await api.approveFiling(filingId, comment);
          setMessage('Filing approved!');
          break;
        case 'reject':
          result = await api.rejectFiling(filingId, comment);
          setMessage('Filing rejected.');
          break;
        case 'file':
          result = await api.fileFiling(filingId);
          setMessage('Filed to SEC EDGAR (simulated)');
          break;
      }
      loadFiling();
    } catch (err: any) {
      setMessage(`Error: ${err.message}`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleResolve = async (excId: string) => {
    try {
      await api.resolveException(excId, 'Manually reviewed and resolved');
      loadFiling();
    } catch (err: any) {
      setMessage(`Error: ${err.message}`);
    }
  };

  if (loading) return <LoadingSpinner />;
  if (!filing) return <div>Filing not found</div>;

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-sm text-brand-600 hover:text-brand-700 font-medium">← Back to Filings</button>

      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{filing.fund_name} — {filing.filing_type}</h1>
          <p className="text-slate-500 mt-1">Period ending: {filing.reporting_period_end} · Version {filing.version} · ID: <span className="font-mono">{filing.id}</span></p>
        </div>
        <StatusBadge status={filing.status} />
      </div>

      {message && (
        <div className={`px-4 py-3 rounded-lg text-sm font-medium ${message.startsWith('Error') ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}>
          {message}
        </div>
      )}

      {/* Action Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <h3 className="font-semibold text-slate-900 mb-3">Filing Actions</h3>
        <div className="flex flex-wrap items-center gap-3">
          {filing.status === 'draft' && (
            <button onClick={() => handleAction('validate')} disabled={actionLoading}
              className="flex items-center gap-2 px-4 py-2 bg-brand-600 text-white rounded-lg text-sm font-medium hover:bg-brand-700 disabled:opacity-50">
              <Shield size={14} /> Run Validation
            </button>
          )}
          {filing.status === 'pending_review' && (
            <>
              <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Review comment..."
                className="flex-1 min-w-[200px] px-3 py-2 border border-slate-200 rounded-lg text-sm" />
              <button onClick={() => handleAction('approve')} disabled={actionLoading}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 disabled:opacity-50">
                <CheckCircle2 size={14} /> Approve
              </button>
              <button onClick={() => handleAction('reject')} disabled={actionLoading}
                className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50">
                <XCircle size={14} /> Reject
              </button>
            </>
          )}
          {filing.status === 'approved' && (
            <button onClick={() => handleAction('file')} disabled={actionLoading}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
              <Send size={14} /> Submit to EDGAR
            </button>
          )}
          {filing.status === 'filed' && (
            <p className="text-sm text-emerald-600 font-medium">✓ Filed to SEC EDGAR at {filing.filed_at}</p>
          )}
          {filing.review_comment && (
            <p className="w-full text-sm text-slate-500 mt-2">Review comment: "{filing.review_comment}" — {filing.reviewed_by_name}</p>
          )}
        </div>
      </div>

      {/* Exceptions */}
      {filing.exceptions && filing.exceptions.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-semibold text-slate-900">Data Exceptions ({filing.exceptions.length})</h3>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="text-left px-5 py-2.5 font-semibold text-slate-600">Severity</th>
                <th className="text-left px-5 py-2.5 font-semibold text-slate-600">Rule</th>
                <th className="text-left px-5 py-2.5 font-semibold text-slate-600">Field</th>
                <th className="text-left px-5 py-2.5 font-semibold text-slate-600">Value</th>
                <th className="text-left px-5 py-2.5 font-semibold text-slate-600">Expected</th>
                <th className="text-left px-5 py-2.5 font-semibold text-slate-600">Status</th>
                <th className="text-left px-5 py-2.5 font-semibold text-slate-600">Action</th>
              </tr>
            </thead>
            <tbody>
              {filing.exceptions.map((e: Exception) => (
                <tr key={e.id} className="border-b border-slate-100">
                  <td className="px-5 py-2.5"><SeverityBadge severity={e.severity} /></td>
                  <td className="px-5 py-2.5">
                    <div className="font-mono text-xs text-slate-500">{e.rule_code}</div>
                    <div className="text-slate-700">{e.rule_description}</div>
                  </td>
                  <td className="px-5 py-2.5 font-mono text-xs text-slate-600">{e.field_name}</td>
                  <td className="px-5 py-2.5 font-mono text-xs text-red-600">{e.field_value || '(empty)'}</td>
                  <td className="px-5 py-2.5 text-xs text-slate-500">{e.expected_value}</td>
                  <td className="px-5 py-2.5">
                    {e.resolved ? (
                      <span className="text-emerald-600 text-xs font-medium">✓ Resolved</span>
                    ) : (
                      <span className="text-amber-600 text-xs font-medium">Open</span>
                    )}
                  </td>
                  <td className="px-5 py-2.5">
                    {!e.resolved && (
                      <button onClick={() => handleResolve(e.id)}
                        className="text-xs text-brand-600 hover:text-brand-700 font-medium">
                        Resolve
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Holdings */}
      {filing.holdings && filing.holdings.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="font-semibold text-slate-900">Holdings ({filing.holdings.length})</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="text-left px-5 py-2.5 font-semibold text-slate-600">Issuer</th>
                  <th className="text-left px-5 py-2.5 font-semibold text-slate-600">CUSIP</th>
                  <th className="text-right px-5 py-2.5 font-semibold text-slate-600">Value (USD)</th>
                  <th className="text-right px-5 py-2.5 font-semibold text-slate-600">% NAV</th>
                  <th className="text-left px-5 py-2.5 font-semibold text-slate-600">Category</th>
                  <th className="text-left px-5 py-2.5 font-semibold text-slate-600">Country</th>
                  <th className="text-left px-5 py-2.5 font-semibold text-slate-600">FV Level</th>
                </tr>
              </thead>
              <tbody>
                {filing.holdings.map((h: Holding) => (
                  <tr key={h.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                    <td className="px-5 py-2.5">
                      <div className="font-medium text-slate-900">{h.issuer_name || <span className="text-red-400 italic">Missing</span>}</div>
                      <div className="text-xs text-slate-400">{h.title_of_issue}</div>
                    </td>
                    <td className="px-5 py-2.5 font-mono text-xs text-slate-600">{h.cusip}</td>
                    <td className="px-5 py-2.5 text-right font-mono text-slate-900">${h.value_usd.toLocaleString()}</td>
                    <td className="px-5 py-2.5 text-right text-slate-600">{h.percentage_of_nav?.toFixed(2)}%</td>
                    <td className="px-5 py-2.5 text-slate-600">{h.asset_category}</td>
                    <td className="px-5 py-2.5 text-slate-600">{h.investment_country}</td>
                    <td className="px-5 py-2.5 text-slate-600">{h.fair_value_level || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Holdings Page ───────────────────────────────────────────────────────────

function HoldingsPage() {
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getHoldings().then(setHoldings).finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  const totalValue = holdings.reduce((sum, h) => sum + h.value_usd, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Fund Holdings</h1>
          <p className="text-slate-500 mt-1">{holdings.length} holdings · ${totalValue.toLocaleString()} total value</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="text-left px-5 py-3 font-semibold text-slate-600">Issuer</th>
                <th className="text-left px-5 py-3 font-semibold text-slate-600">CUSIP</th>
                <th className="text-left px-5 py-3 font-semibold text-slate-600">Fund</th>
                <th className="text-right px-5 py-3 font-semibold text-slate-600">Balance</th>
                <th className="text-right px-5 py-3 font-semibold text-slate-600">Value (USD)</th>
                <th className="text-right px-5 py-3 font-semibold text-slate-600">% NAV</th>
                <th className="text-left px-5 py-3 font-semibold text-slate-600">Category</th>
              </tr>
            </thead>
            <tbody>
              {holdings.map((h) => (
                <tr key={h.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                  <td className="px-5 py-3">
                    <div className="font-medium text-slate-900">{h.issuer_name || <span className="text-red-400 italic">Missing</span>}</div>
                    <div className="text-xs text-slate-400">{h.title_of_issue}</div>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-600">{h.cusip}</td>
                  <td className="px-5 py-3 text-slate-600">{h.fund_name} <span className="text-xs text-slate-400">({h.ticker})</span></td>
                  <td className="px-5 py-3 text-right font-mono text-slate-700">{h.balance.toLocaleString()}</td>
                  <td className="px-5 py-3 text-right font-mono text-slate-900">${h.value_usd.toLocaleString()}</td>
                  <td className="px-5 py-3 text-right text-slate-600">{h.percentage_of_nav?.toFixed(2)}%</td>
                  <td className="px-5 py-3 text-slate-600">{h.asset_category}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Exceptions Page ─────────────────────────────────────────────────────────

function ExceptionsPage() {
  const [exceptions, setExceptions] = useState<Exception[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'open' | 'resolved'>('open');

  const load = useCallback(() => {
    setLoading(true);
    const params: any = {};
    if (filter === 'open') params.resolved = '0';
    if (filter === 'resolved') params.resolved = '1';
    api.getExceptions(params).then(setExceptions).finally(() => setLoading(false));
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const handleResolve = async (id: string) => {
    await api.resolveException(id, 'Reviewed and resolved');
    load();
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Data Exceptions</h1>
          <p className="text-slate-500 mt-1">Validation issues across all filings</p>
        </div>
        <div className="flex gap-1 bg-slate-100 rounded-lg p-0.5">
          {(['open', 'all', 'resolved'] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition ${filter === f ? 'bg-white shadow text-slate-900' : 'text-slate-500 hover:text-slate-700'}`}>
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Severity</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Rule</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Issuer</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Field</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Value</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Expected</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Action</th>
            </tr>
          </thead>
          <tbody>
            {exceptions.map((e) => (
              <tr key={e.id} className="border-b border-slate-100">
                <td className="px-5 py-3"><SeverityBadge severity={e.severity} /></td>
                <td className="px-5 py-3">
                  <div className="font-mono text-xs text-slate-400">{e.rule_code}</div>
                  <div className="text-slate-700">{e.rule_description}</div>
                </td>
                <td className="px-5 py-3 text-slate-600">{e.issuer_name || '—'}</td>
                <td className="px-5 py-3 font-mono text-xs text-slate-600">{e.field_name}</td>
                <td className="px-5 py-3 font-mono text-xs text-red-600">{e.field_value || '(empty)'}</td>
                <td className="px-5 py-3 text-xs text-slate-500">{e.expected_value}</td>
                <td className="px-5 py-3">
                  {e.resolved ? (
                    <span className="text-emerald-600 text-xs font-medium">✓ Resolved</span>
                  ) : (
                    <button onClick={() => handleResolve(e.id)} className="text-xs text-brand-600 hover:text-brand-700 font-medium">
                      Resolve
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {exceptions.length === 0 && (
              <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-400">No exceptions found</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Audit Log Page ──────────────────────────────────────────────────────────

function AuditLogPage() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getAuditLog({ limit: '100' }).then(setLogs).finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Audit Trail</h1>
        <p className="text-slate-500 mt-1">Complete log of all system actions — who, what, when</p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200">
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Timestamp</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">User</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Action</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Entity</th>
              <th className="text-left px-5 py-3 font-semibold text-slate-600">Details</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => {
              let details: Record<string, any> = {};
              try { details = log.details ? JSON.parse(log.details) : {}; } catch {}
              return (
                <tr key={log.id} className="border-b border-slate-100">
                  <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">{new Date(log.created_at).toLocaleString()}</td>
                  <td className="px-5 py-3 text-slate-700 font-medium">{log.performer_name || log.performed_by}</td>
                  <td className="px-5 py-3">
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-mono">
                      {log.action}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <span className="text-slate-500">{log.entity_type}/</span>
                    <span className="font-mono text-xs text-slate-700">{log.entity_id}</span>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-500 max-w-xs truncate">
                    {Object.entries(details).map(([k, v]) => `${k}: ${v}`).join(', ') || '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Loading Spinner ─────────────────────────────────────────────────────────

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-20">
      <RefreshCw className="animate-spin text-brand-500" size={24} />
    </div>
  );
}

// ─── Main App ────────────────────────────────────────────────────────────────

export default function App() {
  const [page, setPage] = useState<Page>('dashboard');
  const [selectedFilingId, setSelectedFilingId] = useState<string>('');

  const navItems = [
    { id: 'dashboard' as Page, label: 'Dashboard', icon: LayoutDashboard },
    { id: 'filings' as Page, label: 'Filings', icon: FileText },
    { id: 'holdings' as Page, label: 'Holdings', icon: Database },
    { id: 'exceptions' as Page, label: 'Exceptions', icon: AlertTriangle },
    { id: 'audit' as Page, label: 'Audit Trail', icon: ClipboardList },
  ];

  const handleSelectFiling = (id: string) => {
    setSelectedFilingId(id);
    setPage('filing-detail');
  };

  return (
    <div className="min-h-screen flex">
      {/* Sidebar */}
      <aside className="w-64 bg-slate-900 text-white flex flex-col shrink-0">
        <div className="px-6 py-5 border-b border-slate-700/50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-brand-500 flex items-center justify-center">
              <Shield size={18} className="text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-wide">ETF Compliance</h1>
              <p className="text-[10px] text-slate-400 tracking-wider uppercase">N-Port Filing System</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-0.5">
          {navItems.map((item) => {
            const active = page === item.id || (page === 'filing-detail' && item.id === 'filings');
            return (
              <button key={item.id} onClick={() => setPage(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition
                  ${active ? 'bg-brand-600/20 text-brand-300' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'}`}>
                <item.icon size={18} />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="px-5 py-4 border-t border-slate-700/50">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-brand-600 flex items-center justify-center text-xs font-bold">AR</div>
            <div>
              <p className="text-sm font-medium text-slate-200">Arul Michael Raja</p>
              <p className="text-xs text-slate-500">Admin</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-6 py-8">
          {page === 'dashboard' && <DashboardPage onNavigate={setPage} />}
          {page === 'filings' && <FilingsPage onSelectFiling={handleSelectFiling} />}
          {page === 'filing-detail' && <FilingDetailPage filingId={selectedFilingId} onBack={() => setPage('filings')} />}
          {page === 'holdings' && <HoldingsPage />}
          {page === 'exceptions' && <ExceptionsPage />}
          {page === 'audit' && <AuditLogPage />}
        </div>
      </main>
    </div>
  );
}
