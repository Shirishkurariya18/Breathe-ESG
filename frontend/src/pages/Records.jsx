import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getRecords, approveRecord, rejectRecord, bulkApprove } from '../api';
import { CheckCircle, XCircle, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';

const SCOPES = ['', '1', '2', '3'];
const STATUSES = ['', 'pending', 'approved', 'rejected', 'suspicious'];
const SOURCES = ['', 'sap', 'utility', 'travel'];

export default function Records({ tenantId }) {
  const [searchParams] = useSearchParams();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState('');
  const [status, setStatus] = useState(searchParams.get('status') || '');
  const [sourceType, setSourceType] = useState('');
  const [selected, setSelected] = useState([]);
  const [expanded, setExpanded] = useState(null);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [reviewer] = useState('analyst');

  const load = useCallback(() => {
    if (!tenantId) return;
    setLoading(true);
    const params = { tenant: tenantId, page };
    if (scope) params.scope = scope;
    if (status) params.status = status;
    if (sourceType) params.source_type = sourceType;
    getRecords(params)
      .then(r => {
        setRecords(r.data.results || r.data);
        setTotalCount(r.data.count || (r.data.results || r.data).length);
      })
      .finally(() => setLoading(false));
  }, [tenantId, scope, status, sourceType, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setStatus(searchParams.get('status') || ''); }, [searchParams]);

  const handleApprove = async (id) => {
    await approveRecord(id, { reviewer });
    load();
  };
  const handleReject = async (id) => {
    await rejectRecord(id, { reviewer });
    load();
  };
  const handleBulkApprove = async () => {
    await bulkApprove(selected, reviewer);
    setSelected([]);
    load();
  };

  const toggleSelect = (id) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  const toggleAll = () => setSelected(s => s.length === records.length ? [] : records.map(r => r.id));

  const statusBadge = (s) => {
    const map = { pending: 'badge-pending', approved: 'badge-approved', rejected: 'badge-rejected', suspicious: 'badge-suspicious' };
    return <span className={`badge ${map[s] || ''}`}>{s}</span>;
  };

  const scopeBadge = (s) => {
    const map = { '1': ['badge-scope1', 'Scope 1'], '2': ['badge-scope2', 'Scope 2'], '3': ['badge-scope3', 'Scope 3'] };
    const [cls, label] = map[s] || ['', s];
    return <span className={`badge ${cls}`}>{label}</span>;
  };

  if (!tenantId) return <div className="page"><div className="empty-state"><p>Select a tenant first.</p></div></div>;

  return (
    <div className="page">
      <div className="page-header" style={{display:'flex', alignItems:'flex-start', justifyContent:'space-between'}}>
        <div>
          <h2>Emission Records</h2>
          <p>{totalCount} total records</p>
        </div>
        <button className="btn btn-outline btn-sm" onClick={load}>
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      <div className="filters">
        <select className="filter-select" value={scope} onChange={e => { setScope(e.target.value); setPage(1); }}>
          <option value="">All Scopes</option>
          <option value="1">Scope 1 — Direct</option>
          <option value="2">Scope 2 — Electricity</option>
          <option value="3">Scope 3 — Travel</option>
        </select>
        <select className="filter-select" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="suspicious">Suspicious</option>
        </select>
        <select className="filter-select" value={sourceType} onChange={e => { setSourceType(e.target.value); setPage(1); }}>
          <option value="">All Sources</option>
          <option value="sap">SAP</option>
          <option value="utility">Utility</option>
          <option value="travel">Travel</option>
        </select>
        {selected.length > 0 && (
          <button className="btn btn-success btn-sm" onClick={handleBulkApprove}>
            <CheckCircle size={13} /> Approve {selected.length} selected
          </button>
        )}
      </div>

      <div className="card">
        <div className="table-wrap">
          {loading ? (
            <div className="empty-state"><div className="spinner" style={{margin:'0 auto'}} /></div>
          ) : records.length === 0 ? (
            <div className="empty-state"><p>No records match your filters.</p></div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th><input type="checkbox" className="checkbox" checked={selected.length === records.length && records.length > 0} onChange={toggleAll} /></th>
                  <th>Scope</th>
                  <th>Category</th>
                  <th>Date</th>
                  <th>Quantity</th>
                  <th>Unit</th>
                  <th>Source</th>
                  <th>Facility</th>
                  <th>Status</th>
                  <th>Actions</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {records.map(r => (
                  <>
                    <tr key={r.id} style={r.status === 'suspicious' ? {background:'#FFFBEB'} : {}}>
                      <td><input type="checkbox" className="checkbox" checked={selected.includes(r.id)} onChange={() => toggleSelect(r.id)} /></td>
                      <td>{scopeBadge(r.scope)}</td>
                      <td style={{fontWeight:500}}>{r.category}</td>
                      <td className="text-muted">{r.activity_date}</td>
                      <td style={{fontFamily:'monospace'}}>{Number(r.quantity).toFixed(2)}</td>
                      <td className="text-muted">{r.unit}</td>
                      <td><span className={`badge badge-${r.batch_source_type}`}>{r.batch_source_type}</span></td>
                      <td className="text-muted" style={{maxWidth:120, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{r.facility_or_cost_center || '—'}</td>
                      <td>{statusBadge(r.status)}</td>
                      <td>
                        {(r.status === 'pending' || r.status === 'suspicious') && (
                          <div style={{display:'flex', gap:4}}>
                            <button className="btn btn-success btn-sm" onClick={() => handleApprove(r.id)} title="Approve">✓</button>
                            <button className="btn btn-danger btn-sm" onClick={() => handleReject(r.id)} title="Reject">✗</button>
                          </div>
                        )}
                      </td>
                      <td>
                        <button className="btn btn-outline btn-sm" onClick={() => setExpanded(expanded === r.id ? null : r.id)}>
                          {expanded === r.id ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>
                      </td>
                    </tr>
                    {expanded === r.id && (
                      <tr key={`${r.id}-exp`}>
                        <td colSpan={11} style={{background:'#F9FAFB', padding:'12px 20px'}}>
                          <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:16}}>
                            <div>
                              <div style={{fontSize:12, fontWeight:600, color:'#6B7280', marginBottom:6, textTransform:'uppercase', letterSpacing:'0.04em'}}>Record Details</div>
                              <div style={{fontSize:13, lineHeight:1.7}}>
                                <div><strong>ID:</strong> {r.id}</div>
                                <div><strong>Original:</strong> {r.quantity_original} {r.unit_original}</div>
                                <div><strong>Reviewed by:</strong> {r.reviewed_by || '—'}</div>
                                <div><strong>Notes:</strong> {r.notes || '—'}</div>
                                <div><strong>Row #:</strong> {r.source_row_number}</div>
                                <div><strong>Batch:</strong> {r.batch_filename}</div>
                              </div>
                            </div>
                            <div>
                              <div style={{fontSize:12, fontWeight:600, color:'#6B7280', marginBottom:6, textTransform:'uppercase', letterSpacing:'0.04em'}}>Raw Source Data</div>
                              <div className="raw-json">{JSON.stringify(r.raw_data, null, 2)}</div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="pagination">
          <span>{totalCount} records</span>
          <button className="btn btn-outline btn-sm" onClick={() => setPage(p => Math.max(1, p-1))} disabled={page === 1}>← Prev</button>
          <span>Page {page}</span>
          <button className="btn btn-outline btn-sm" onClick={() => setPage(p => p+1)} disabled={records.length < 50}>Next →</button>
        </div>
      </div>
    </div>
  );
}
