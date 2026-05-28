import { useEffect, useState } from 'react';
import { getStats, getBatches } from '../api';
import { BarChart2, Leaf, Zap, Plane, AlertTriangle, CheckCircle, Clock, XCircle } from 'lucide-react';

export default function Dashboard({ tenantId }) {
  const [stats, setStats] = useState(null);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tenantId) return;
    Promise.all([getStats(tenantId), getBatches(tenantId)])
      .then(([s, b]) => { setStats(s.data); setBatches(b.data.results || b.data); })
      .finally(() => setLoading(false));
  }, [tenantId]);

  if (!tenantId) return <div className="page"><div className="empty-state"><p>Select a tenant to get started.</p></div></div>;
  if (loading) return <div className="page"><div className="empty-state"><div className="spinner" style={{margin:'0 auto'}} /></div></div>;

  const recentBatches = (Array.isArray(batches) ? batches : []).slice(0, 5);

  return (
    <div className="page">
      <div className="page-header">
        <h2>Dashboard</h2>
        <p>Overview of all ingested emission records</p>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-val">{stats?.total_records ?? 0}</div>
          <div className="stat-label">Total Records</div>
        </div>
        <div className="stat-card amber">
          <div className="stat-val">{stats?.pending ?? 0}</div>
          <div className="stat-label">⏳ Pending Review</div>
        </div>
        <div className="stat-card green">
          <div className="stat-val">{stats?.approved ?? 0}</div>
          <div className="stat-label">✅ Approved</div>
        </div>
        <div className="stat-card red">
          <div className="stat-val">{stats?.suspicious ?? 0}</div>
          <div className="stat-label">⚠️ Flagged</div>
        </div>
        <div className="stat-card red">
          <div className="stat-val">{stats?.rejected ?? 0}</div>
          <div className="stat-label">❌ Rejected</div>
        </div>
        <div className="stat-card">
          <div className="stat-val">{stats?.total_batches ?? 0}</div>
          <div className="stat-label">Ingestion Batches</div>
        </div>
      </div>

      <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:16, marginBottom:24}}>
        <div className="card">
          <div className="card-header"><span className="card-title">Scope Breakdown</span></div>
          <div className="card-body">
            {[
              { label: 'Scope 1 — Direct (Fuel)', count: stats?.scopes?.scope_1, color: '#EF4444', bg: '#FEF2F2' },
              { label: 'Scope 2 — Electricity', count: stats?.scopes?.scope_2, color: '#3B82F6', bg: '#EFF6FF' },
              { label: 'Scope 3 — Travel & Chain', count: stats?.scopes?.scope_3, color: '#8B5CF6', bg: '#F5F3FF' },
            ].map(s => (
              <div key={s.label} style={{display:'flex', alignItems:'center', gap:12, marginBottom:12}}>
                <div style={{width:32, height:32, borderRadius:8, background:s.bg, display:'flex', alignItems:'center', justifyContent:'center', color:s.color, fontWeight:700, fontSize:13, flexShrink:0}}>{s.count ?? 0}</div>
                <div style={{flex:1}}>
                  <div style={{fontSize:13, fontWeight:500}}>{s.label}</div>
                  <div style={{height:4, background:'#F3F4F6', borderRadius:99, marginTop:4}}>
                    <div style={{height:4, width:`${Math.min(100, ((s.count||0)/(stats?.total_records||1))*100)}%`, background:s.color, borderRadius:99}} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-header"><span className="card-title">Review Status</span></div>
          <div className="card-body">
            {[
              { label: 'Pending', val: stats?.pending, color: '#F59E0B' },
              { label: 'Approved', val: stats?.approved, color: '#1D9E75' },
              { label: 'Flagged Suspicious', val: stats?.suspicious, color: '#F97316' },
              { label: 'Rejected', val: stats?.rejected, color: '#EF4444' },
            ].map(r => (
              <div key={r.label} style={{display:'flex', alignItems:'center', justifyContent:'space-between', padding:'8px 0', borderBottom:'1px solid #F3F4F6'}}>
                <div style={{display:'flex', alignItems:'center', gap:8}}>
                  <div style={{width:8, height:8, borderRadius:'50%', background:r.color}} />
                  <span style={{fontSize:13}}>{r.label}</span>
                </div>
                <span style={{fontWeight:600, color:r.color}}>{r.val ?? 0}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header"><span className="card-title">Recent Ingestion Batches</span></div>
        <div className="table-wrap">
          <table>
            <thead><tr>
              <th>File</th><th>Source</th><th>Status</th><th>Total</th><th>Parsed</th><th>Errors</th><th>Uploaded</th>
            </tr></thead>
            <tbody>
              {recentBatches.length === 0 && (
                <tr><td colSpan={7} style={{textAlign:'center', color:'#9CA3AF', padding:32}}>No batches yet. Upload data to get started.</td></tr>
              )}
              {recentBatches.map(b => (
                <tr key={b.id}>
                  <td style={{fontWeight:500}}>{b.filename}</td>
                  <td><span className={`badge badge-${b.source_type}`}>{b.source_type_display || b.source_type}</span></td>
                  <td><span className={`badge badge-${b.status === 'done' ? 'approved' : b.status === 'failed' ? 'rejected' : 'pending'}`}>{b.status}</span></td>
                  <td>{b.total_rows}</td>
                  <td style={{color:'#1D9E75'}}>{b.parsed_rows}</td>
                  <td style={{color: b.failed_rows > 0 ? '#EF4444' : 'inherit'}}>{b.failed_rows}</td>
                  <td className="text-muted">{new Date(b.uploaded_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
