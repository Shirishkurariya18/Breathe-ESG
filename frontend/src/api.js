import axios from 'axios';

const BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

const api = axios.create({ baseURL: BASE });

export const getTenants = () => api.get('/tenants/');
export const createTenant = (data) => api.post('/tenants/', data);
export const getStats = (tenantId) => api.get('/stats/', { params: { tenant: tenantId } });
export const getBatches = (tenantId) => api.get('/batches/', { params: { tenant: tenantId } });
export const getRecords = (params) => api.get('/records/', { params });
export const approveRecord = (id, data) => api.post(`/records/${id}/approve/`, data);
export const rejectRecord = (id, data) => api.post(`/records/${id}/reject/`, data);
export const bulkApprove = (ids, reviewer) => api.post('/records/bulk_approve/', { ids, reviewer });
export const uploadFile = (formData) => api.post('/upload/', formData, {
  headers: { 'Content-Type': 'multipart/form-data' },
});
export const getAuditLogs = (recordId) => api.get('/audit-logs/', { params: { record: recordId } });

export default api;
