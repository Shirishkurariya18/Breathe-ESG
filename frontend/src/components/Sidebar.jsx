import { NavLink } from 'react-router-dom';
import { LayoutDashboard, Upload, Table2, FileCheck, History, Building2 } from 'lucide-react';

export default function Sidebar({ tenant }) {
  return (
    <div className="sidebar">
      <div className="sidebar-logo">
        <h1>🌱 Breathe ESG</h1>
        <p>Emissions Data Platform</p>
      </div>
      <nav className="sidebar-nav">
        <div className="nav-section">Main</div>
        <NavLink to="/" className={({isActive}) => `nav-item${isActive ? ' active' : ''}`} end>
          <LayoutDashboard size={16} /> Dashboard
        </NavLink>
        <NavLink to="/upload" className={({isActive}) => `nav-item${isActive ? ' active' : ''}`}>
          <Upload size={16} /> Upload Data
        </NavLink>
        <div className="nav-section">Review</div>
        <NavLink to="/records" className={({isActive}) => `nav-item${isActive ? ' active' : ''}`}>
          <Table2 size={16} /> All Records
        </NavLink>
        <NavLink to="/records?status=pending" className={({isActive}) => `nav-item${isActive ? ' active' : ''}`}>
          <FileCheck size={16} /> Pending Review
        </NavLink>
        <NavLink to="/records?status=suspicious" className={({isActive}) => `nav-item${isActive ? ' active' : ''}`}>
          ⚠️ Flagged
        </NavLink>
        <div className="nav-section">Sources</div>
        <NavLink to="/batches" className={({isActive}) => `nav-item${isActive ? ' active' : ''}`}>
          <History size={16} /> Ingestion Batches
        </NavLink>
        <div className="nav-section">Admin</div>
        <NavLink to="/tenants" className={({isActive}) => `nav-item${isActive ? ' active' : ''}`}>
          <Building2 size={16} /> Tenants
        </NavLink>
      </nav>
      {tenant && (
        <div className="sidebar-tenant">
          <span>Active tenant</span>
          <strong>{tenant.name}</strong>
        </div>
      )}
    </div>
  );
}
