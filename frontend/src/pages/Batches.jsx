import { useEffect, useState } from 'react';
import { getBatches } from '../api';
import { RefreshCw } from 'lucide-react';

export default function Batches({ tenantId }) {
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    if (!tenantId) return;
    setLoading(true);
    getBatches(tenantId)
      .then(r => setBatches(r.data.results || r.data))
      .finally(() => setLoading(false));
  };
  useEffect(load, [tenantId]);

  if (!tenantId) return <div className="page"><div className="empty-state"><p>Select a tenant first.</p></div></div>;

  return (
    <div className="page">
      <div className="page-header" style={{display:'flex', alignItems:'flex-start', justifyContent:'space-between'}}>
        <div><h2>Ingestion Batches</h2><p>History of all data uploads</p></div>
        <button className="btn btn-outline btn-sm" onClick={load}><RefreshCw size={13} /> Refresh</button>
      </div>
      <div className="card">
        <div className="table-wrap">
          {loading ? <div className="empty-state"><div className="spinner" style={{margin:'0 auto'}} /></div> :
            batches.length === 0 ? <div className="empty-state"><p>No batches yet.</p></div> : (
            <table>
              <thead><tr>
                <th>Filename</th><th>Source</th><th>Status</th>
                <th>Total Rows</th><th>Parsed OK</th><th>Errors</th><th>Uploaded</th>
              </tr></thead>
              <tbody>
                {batches.map(b => (
                  <tr key={b.id}>
                    <td style={{fontWeight:500}}>{b.filename}</td>
                    <td><span className={`badge badge-${b.source_type}`}>{b.source_type_display || b.source_type}</span></td>
                    <td>
                      <span className={`badge badge-${b.status === 'done' ? 'approved' : b.status === 'failed' ? 'rejected' : 'pending'}`}>
                        {b.status}
                      </span>
                    </td>
                    <td>{b.total_rows}</td>
                    <td style={{color:'#1D9E75', fontWeight:500}}>{b.parsed_rows}</td>
                    <td style={{color: b.failed_rows > 0 ? '#EF4444' : 'inherit', fontWeight: b.failed_rows > 0 ? 600 : 400}}>
                      {b.failed_rows}
                    </td>
                    <td className="text-muted">{new Date(b.uploaded_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
