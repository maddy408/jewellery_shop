import { apiClient } from './client.js';

// Thin wrappers — one function per endpoint, no business logic here (that stays server-side).
const list = (path) => (params) => apiClient.get(path, { params }).then((r) => r.data);
const listData = (path) => (params) => apiClient.get(path, { params }).then((r) => (Array.isArray(r.data) ? r.data : r.data?.data || []));
const getOne = (path) => (id) => apiClient.get(`${path}/${id}`).then((r) => r.data);
const create = (path) => (data) => apiClient.post(path, data).then((r) => r.data);
const update = (path) => (id, data) => apiClient.put(`${path}/${id}`, data).then((r) => r.data);
const remove = (path) => (id) => apiClient.delete(`${path}/${id}`).then((r) => r.data);

export const itemsApi = { list: list('/items'), get: getOne('/items'), create: create('/items'), update: update('/items'), remove: remove('/items') };
export const piecesApi = {
  list: list('/pieces'),
  getByBarcode: (barcode) => apiClient.get(`/pieces/barcode/${encodeURIComponent(barcode)}`).then((r) => r.data),
  create: create('/pieces'),
  transition: (id, data) => apiClient.post(`/pieces/${id}/transition`, data).then((r) => r.data),
};
export const categoriesApi = { list: list('/categories'), create: create('/categories'), update: update('/categories'), remove: remove('/categories') };
export const puritiesApi = { list: list('/purities'), create: create('/purities'), update: update('/purities') };
export const metalTypesApi = { list: listData('/metal-types') };
export const taxCodesApi = { list: listData('/tax-codes'), create: create('/tax-codes'), update: update('/tax-codes') };
export const branchesApi = { list: listData('/branches') };
export const suppliersApi = { list: list('/suppliers'), get: getOne('/suppliers'), create: create('/suppliers'), update: update('/suppliers'), remove: remove('/suppliers') };
export const goldsmithsApi = { list: list('/goldsmiths'), create: create('/goldsmiths') };
export const customersApi = { list: list('/customers'), get: getOne('/customers'), create: create('/customers'), update: update('/customers'), remove: remove('/customers') };

export const metalRatesApi = {
  list: () => apiClient.get('/metal-rates').then((r) => r.data),
  refresh: (force) => apiClient.post('/metal-rates/refresh', null, { params: force ? { force: 1 } : {} }).then((r) => r.data),
  setManual: (purity_id, rate_per_gram) => apiClient.post('/metal-rates/manual', { purity_id, rate_per_gram }).then((r) => r.data),
  setMode: (purity_id, mode) => apiClient.post('/metal-rates/mode', { purity_id, mode }).then((r) => r.data),
  history: (params) => apiClient.get('/metal-rates/history', { params }).then((r) => r.data),
};

export const invoicesApi = {
  list: list('/invoices'),
  get: getOne('/invoices'),
  update: update('/invoices'),
  remove: remove('/invoices'),
  calculate: (payload) => apiClient.post('/invoices/calculate', payload).then((r) => r.data),
  hold: (payload) => apiClient.post('/invoices/hold', payload).then((r) => r.data),
  discardHold: (id) => apiClient.delete(`/invoices/${id}/hold`).then((r) => r.data),
  complete: (payload) => apiClient.post('/invoices/complete', payload).then((r) => r.data),
  cancel: (id, reason) => apiClient.post(`/invoices/${id}/cancel`, { reason }).then((r) => r.data),
};

export const oldGoldApi = { list: list('/old-gold-exchanges'), get: getOne('/old-gold-exchanges'), create: create('/old-gold-exchanges') };
export const purchasesApi = { list: list('/purchases'), get: getOne('/purchases'), create: create('/purchases') };
export const manufacturingApi = {
  list: list('/manufacturing-orders'),
  get: getOne('/manufacturing-orders'),
  issue: create('/manufacturing-orders'),
  receive: (id, data) => apiClient.post(`/manufacturing-orders/${id}/receive`, data).then((r) => r.data),
  rawStock: (params) => apiClient.get('/raw-metal-stock', { params }).then((r) => r.data),
  addRawStock: (data) => apiClient.post('/raw-metal-stock', data).then((r) => r.data),
};
export const cashSessionApi = {
  current: (params) => apiClient.get('/cash-sessions/current', { params }).then((r) => r.data),
  open: (data) => apiClient.post('/cash-sessions/open', data).then((r) => r.data),
  close: (id, data) => apiClient.post(`/cash-sessions/${id}/close`, data).then((r) => r.data),
};
export const dashboardApi = { summary: (params) => apiClient.get('/dashboard/summary', { params }).then((r) => r.data) };
export const settingsApi = { get: () => apiClient.get('/settings').then((r) => r.data), update: (data) => apiClient.put('/settings', data).then((r) => r.data) };
export const usersApi = {
  list: list('/users'),
  create: create('/users'),
  update: update('/users'),
  remove: remove('/users'),
  roles: () => apiClient.get('/roles').then((r) => r.data),
  permissions: () => apiClient.get('/permissions').then((r) => r.data),
  rolePermissions: (roleId) => apiClient.get(`/roles/${roleId}/permissions`).then((r) => r.data),
  setRolePermissions: (roleId, permission_ids) => apiClient.put(`/roles/${roleId}/permissions`, { permission_ids }).then((r) => r.data),
};
export const expensesApi = { list: list('/expenses'), create: create('/expenses') };
export const expenseCategoriesApi = { list: list('/expense-categories') };
export const advancesApi = { list: list('/advances'), create: create('/advances') };
export const repairJobsApi = {
  list: list('/repair-jobs'),
  get: getOne('/repair-jobs'),
  create: create('/repair-jobs'),
  updateStatus: (id, data) => apiClient.put(`/repair-jobs/${id}/status`, data).then((r) => r.data),
  recordPayment: (id, data) => apiClient.post(`/repair-jobs/${id}/payment`, data).then((r) => r.data),
};

export const salesReturnsApi = {
  list: list('/sales-returns'),
  get: getOne('/sales-returns'),
  create: create('/sales-returns'),
  approve: (id) => apiClient.post(`/sales-returns/${id}/approve`).then((r) => r.data),
};
export const purchaseReturnsApi = {
  list: list('/purchase-returns'),
  get: getOne('/purchase-returns'),
  create: create('/purchase-returns'),
};

export const reportsApi = {
  salesSummary: (params) => apiClient.get('/reports/sales-summary', { params }).then((r) => r.data),
  itemWiseSales: (params) => apiClient.get('/reports/item-wise-sales', { params }).then((r) => r.data),
  metalWiseSales: (params) => apiClient.get('/reports/metal-wise-sales', { params }).then((r) => r.data),
  purityWiseSales: (params) => apiClient.get('/reports/purity-wise-sales', { params }).then((r) => r.data),
  stockValuation: (params) => apiClient.get('/reports/stock-valuation', { params }).then((r) => r.data),
  lowStock: (params) => apiClient.get('/reports/low-stock', { params }).then((r) => r.data),
  customerOutstanding: () => apiClient.get('/reports/customer-outstanding').then((r) => r.data),
  supplierOutstanding: () => apiClient.get('/reports/supplier-outstanding').then((r) => r.data),
  expenseReport: (params) => apiClient.get('/reports/expense-report', { params }).then((r) => r.data),
  incomeReport: (params) => apiClient.get('/reports/income-report', { params }).then((r) => r.data),
  profitLoss: (params) => apiClient.get('/reports/profit-loss', { params }).then((r) => r.data),
  metalMovement: (params) => apiClient.get('/reports/metal-movement', { params }).then((r) => r.data),
  oldGoldExchangeReport: (params) => apiClient.get('/reports/old-gold-exchange-report', { params }).then((r) => r.data),
  dayClosingReport: (params) => apiClient.get('/reports/day-closing-report', { params }).then((r) => r.data),
};

export const stockVerificationApi = {
  list: list('/stock-verifications'),
  get: getOne('/stock-verifications'),
  create: create('/stock-verifications'),
  scan: (id, data) => apiClient.post(`/stock-verifications/${id}/scan`, data).then((r) => r.data),
  submit: (id) => apiClient.post(`/stock-verifications/${id}/submit`).then((r) => r.data),
  approve: (id) => apiClient.post(`/stock-verifications/${id}/approve`).then((r) => r.data),
  reject: (id, data) => apiClient.post(`/stock-verifications/${id}/reject`, data).then((r) => r.data),
};

export const auditLogApi = {
  list: list('/audit-logs'),
  actions: () => apiClient.get('/audit-logs/actions').then((r) => r.data),
};

export const barcodeLabelsApi = {
  summary: () => apiClient.get('/barcode-labels/summary').then((r) => r.data),
  markPrinted: (piece_ids) => apiClient.post('/barcode-labels/mark-printed', { piece_ids }).then((r) => r.data),
  regenerateStuck: () => apiClient.post('/barcode-labels/regenerate-stuck').then((r) => r.data),
};
