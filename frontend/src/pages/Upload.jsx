import { useState, useRef } from 'react';
import { uploadFile } from '../api';
import { Upload as UploadIcon, CheckCircle, XCircle, AlertTriangle } from 'lucide-react';

const SOURCES = [
  { key: 'sap', label: 'SAP — Fuel & Procurement', scope: 'Scope 1', color: '#92400E', bg: '#FEF3C7',
    hint: 'CSV with German or English headers. Columns: Buchungsdatum/posting_date, Werk/plant, Material, Menge/quantity, Einheit/unit, Kostenstelle/cost_center',
    sample: `Buchungsdatum,Werk,Material,Menge,Einheit,Kostenstelle,Materialkurztext\n15.03.2024,PL01,DIESEL,450.5,L,CC-OPS-01,Diesel Fuel\n16.03.2024,PL01,NATURAL_GAS,1200,M3,CC-UTIL-03,Natural Gas` },
  { key: 'utility', label: 'Utility Portal — Electricity', scope: 'Scope 2', color: '#1D4ED8', bg: '#EFF6FF',
    hint: 'CSV from utility portal. Columns: meter_id, service_address, billing_start, billing_end, usage_kwh, tariff_code',
    sample: `meter_id,service_address,billing_start,billing_end,usage_kwh,tariff_code\nMTR-4421,Building A,2024-02-18,2024-03-19,4821.3,B19-E\nMTR-4422,Building B,2024-02-15,2024-03-14,18750.0,B20-I` },
  { key: 'travel', label: 'Corporate Travel — Flights/Hotels', scope: 'Scope 3', color: '#166534', bg: '#F0FDF4',
    hint: 'Concur/Navan CSV export. Columns: trip_id, traveler_id, type (flight/hotel/ground), origin, destination, date, cabin_class, nights, city, distance_km',
    sample: `trip_id,traveler_id,type,origin,destination,date,cabin_class,nights,city,distance_km\nT-001,EMP-042,flight,BOM,LHR,2024-03-05,economy,,,\nT-002,EMP-042,hotel,,,2024-03-06,,,3,London` },
];

export default function Upload({ tenantId }) {
  const [selectedSource, setSelectedSource] = useState(null);
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const fileRef = useRef();

  const handleDrop = (e) => {
    e.preventDefault(); setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) setFile(f);
  };

  const handleSubmit = async () => {
    if (!tenantId || !selectedSource || !file) return;
    setUploading(true); setResult(null); setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('source_type', selectedSource);
      fd.append('tenant_id', tenantId);
      const res = await uploadFile(fd);
      setResult(res.data);
      setFile(null);
    } catch (e) {
      setError(e.response?.data?.error || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const downloadSample = (src) => {
    const blob = new Blob([src.sample], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `sample_${src.key}.csv`; a.click();
  };

  if (!tenantId) return <div className="page"><div className="empty-state"><p>Select a tenant first.</p></div></div>;

  return (
    <div className="page">
      <div className="page-header">
        <h2>Upload Data</h2>
        <p>Ingest emission data from SAP, utility portals, or corporate travel platforms</p>
      </div>

      {/* Source type selector */}
      <div style={{display:'grid', gridTemplateColumns:'repeat(3, 1fr)', gap:16, marginBottom:24}}>
        {SOURCES.map(s => (
          <div key={s.key}
            onClick={() => { setSelectedSource(s.key); setResult(null); setError(''); }}
            style={{
              border: selectedSource === s.key ? `2px solid ${s.color}` : '2px solid #E5E7EB',
              borderRadius: 10, padding: 16, cursor: 'pointer',
              background: selectedSource === s.key ? s.bg : 'white',
              transition: 'all 0.15s',
            }}>
            <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:6}}>
              <span style={{fontWeight:600, fontSize:14, color: selectedSource === s.key ? s.color : '#374151'}}>{s.label}</span>
              <span className="badge" style={{background: s.bg, color: s.color}}>{s.scope}</span>
            </div>
            <p style={{fontSize:12, color:'#6B7280', lineHeight:1.4, marginBottom:10}}>{s.hint}</p>
            <button className="btn btn-outline btn-sm" onClick={(e) => { e.stopPropagation(); downloadSample(s); }}>
              ↓ Sample CSV
            </button>
          </div>
        ))}
      </div>

      {selectedSource && (
        <div className="card" style={{marginBottom:20}}>
          <div className="card-header">
            <span className="card-title">Upload File</span>
            <span className="text-muted">CSV format · UTF-8 encoding</span>
          </div>
          <div className="card-body">
            <div
              className={`upload-zone${dragging ? ' dragover' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileRef.current.click()}
            >
              <UploadIcon size={32} color="#9CA3AF" style={{margin:'0 auto 12px'}} />
              {file ? (
                <>
                  <h3 style={{color:'#1D9E75'}}>✓ {file.name}</h3>
                  <p>{(file.size / 1024).toFixed(1)} KB · ready to upload</p>
                </>
              ) : (
                <>
                  <h3>Drop your CSV here or click to browse</h3>
                  <p>Supports CSV · UTF-8 · any size</p>
                </>
              )}
              <input type="file" accept=".csv,.txt" ref={fileRef} style={{display:'none'}}
                onChange={(e) => setFile(e.target.files[0])} />
            </div>

            {error && <div className="alert alert-error mt-4">⚠️ {error}</div>}

            {result && (
              <div className="alert alert-success mt-4">
                ✅ Ingested successfully — {result.parsed} rows parsed, {result.failed} errors, {result.suspicious} flagged suspicious
              </div>
            )}

            <div style={{display:'flex', gap:10, marginTop:16}}>
              <button className="btn btn-primary" onClick={handleSubmit}
                disabled={!file || uploading}>
                {uploading ? <><div className="spinner" />Uploading...</> : <><UploadIcon size={15} />Upload & Ingest</>}
              </button>
              {file && <button className="btn btn-outline" onClick={() => setFile(null)}>Clear</button>}
            </div>
          </div>
        </div>
      )}

      {/* Instructions */}
      <div className="card">
        <div className="card-header"><span className="card-title">Format Reference</span></div>
        <div className="card-body">
          <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(280px, 1fr))', gap:16}}>
            {SOURCES.map(s => (
              <div key={s.key} style={{background:'#F9FAFB', borderRadius:8, padding:14}}>
                <div style={{fontWeight:600, fontSize:13, marginBottom:8, color: s.color}}>{s.label}</div>
                <pre style={{fontSize:11, fontFamily:'monospace', whiteSpace:'pre-wrap', color:'#374151', lineHeight:1.5}}>{s.sample}</pre>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
