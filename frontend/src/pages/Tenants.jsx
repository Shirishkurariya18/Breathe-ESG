import { useEffect, useState } from 'react';
import { getTenants, createTenant } from '../api';
import { Building2, Plus } from 'lucide-react';

export default function Tenants({ tenantId, setTenantId }) {
  const [tenants, setTenants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoading(true);
    getTenants().then(r => setTenants(r.data.results || r.data)).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const handleCreate = async () => {
    if (!name || !slug) return;
    setSaving(true);
    try {
      await createTenant({ name, slug });
      setName(''); setSlug(''); setShowForm(false); load();
    } catch(e) { alert(e.response?.data?.slug?.[0] || 'Error creating tenant'); }
    finally { setSaving(false); }
  };

  return (
    <div className="page">
      <div className="page-header" style={{display:'flex', alignItems:'flex-start', justifyContent:'space-between'}}>
        <div><h2>Tenants</h2><p>Manage client organizations</p></div>
        <button className="btn btn-primary btn-sm" onClick={() => setShowForm(s => !s)}>
          <Plus size={13} /> New Tenant
        </button>
      </div>

      {showForm && (
        <div className="card mb-4">
          <div className="card-header"><span className="card-title">Create Tenant</span></div>
          <div className="card-body">
            <div className="form-group">
              <label>Company Name</label>
              <input className="form-control" value={name} onChange={e => { setName(e.target.value); setSlug(e.target.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')); }} placeholder="ACME Corporation" />
            </div>
            <div className="form-group">
              <label>Slug (URL identifier)</label>
              <input className="form-control" value={slug} onChange={e => setSlug(e.target.value)} placeholder="acme-corporation" />
            </div>
            <div style={{display:'flex', gap:8}}>
              <button className="btn btn-primary" onClick={handleCreate} disabled={saving || !name || !slug}>
                {saving ? 'Creating...' : 'Create'}
              </button>
              <button className="btn btn-outline" onClick={() => setShowForm(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="table-wrap">
          {loading ? <div className="empty-state"><div className="spinner" style={{margin:'0 auto'}} /></div> :
            tenants.length === 0 ? <div className="empty-state"><p>No tenants yet.</p></div> : (
            <table>
              <thead><tr><th>Name</th><th>Slug</th><th>ID</th><th>Created</th><th>Action</th></tr></thead>
              <tbody>
                {tenants.map(t => (
                  <tr key={t.id} style={t.id === tenantId ? {background:'#F0FDF4'} : {}}>
                    <td style={{fontWeight:500}}><Building2 size={14} style={{display:'inline', marginRight:6, color:'#9CA3AF'}} />{t.name}</td>
                    <td className="text-muted">{t.slug}</td>
                    <td><span style={{fontFamily:'monospace', fontSize:11, color:'#9CA3AF'}}>{t.id.split('-')[0]}…</span></td>
                    <td className="text-muted">{new Date(t.created_at).toLocaleDateString()}</td>
                    <td>
                      {t.id === tenantId
                        ? <span className="badge badge-approved">✓ Active</span>
                        : <button className="btn btn-outline btn-sm" onClick={() => setTenantId(t.id)}>Select</button>
                      }
                    </td>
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
