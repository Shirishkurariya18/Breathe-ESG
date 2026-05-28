import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import Dashboard from './pages/Dashboard';
import Upload from './pages/Upload';
import Records from './pages/Records';
import Batches from './pages/Batches';
import Tenants from './pages/Tenants';
import { getTenants } from './api';
import './index.css';

export default function App() {
  const [tenantId, setTenantId] = useState(() => localStorage.getItem('tenantId') || '');
  const [tenant, setTenant] = useState(null);

  useEffect(() => {
    getTenants().then(r => {
      const list = r.data.results || r.data;
      if (!tenantId && list.length > 0) {
        setTenantId(list[0].id);
      }
      const found = list.find(t => t.id === tenantId);
      if (found) setTenant(found);
    }).catch(() => {});
  }, [tenantId]);

  useEffect(() => { localStorage.setItem('tenantId', tenantId); }, [tenantId]);

  const handleSetTenantId = (id) => {
    setTenantId(id);
  };

  return (
    <BrowserRouter>
      <div className="app">
        <Sidebar tenant={tenant} />
        <div className="main">
          <Routes>
            <Route path="/" element={<Dashboard tenantId={tenantId} />} />
            <Route path="/upload" element={<Upload tenantId={tenantId} />} />
            <Route path="/records" element={<Records tenantId={tenantId} />} />
            <Route path="/batches" element={<Batches tenantId={tenantId} />} />
            <Route path="/tenants" element={<Tenants tenantId={tenantId} setTenantId={handleSetTenantId} />} />
          </Routes>
        </div>
      </div>
    </BrowserRouter>
  );
}
