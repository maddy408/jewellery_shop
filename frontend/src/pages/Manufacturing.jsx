import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Hammer, Search, Scale, Coins } from 'lucide-react';
import { manufacturingApi, goldsmithsApi, itemsApi, puritiesApi, metalTypesApi } from '../api/resources.js';
import { Card } from '../components/Card.jsx';
import { Button } from '../components/Button.jsx';
import { Badge } from '../components/Badge.jsx';
import { Modal } from '../components/Modal.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { ErrorBanner, LoadingBlock, EmptyState } from '../components/DataState.jsx';
import { useToast } from '../components/Toast.jsx';
import { cleanPayload, getErrorMessage, toArray } from '../utils/format.js';

const EMPTY_ISSUE_FORM = {
  goldsmith_id: '',
  item_id: '',
  metal_type_id: '',
  purity_id: '',
  weight_issued: '',
  expected_completion_date: '',
};

function findRawStockWeight(rawStocks, metalTypeId, purityId, bucket = 'raw_gold') {
  if (!metalTypeId) return 0;
  const row = toArray(rawStocks).find(
    (s) =>
      s.bucket === bucket &&
      String(s.metal_type_id) === String(metalTypeId) &&
      (purityId === null ? s.purity_id == null : String(s.purity_id) === String(purityId))
  );
  return row ? Number(row.weight_on_hand || 0) : 0;
}

function AddRawStockModal({ metalTypes, purities, rawStocks, seed, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({
    source_mode: seed?.source_mode || 'direct',
    metal_type_id: seed?.metal_type_id ? String(seed.metal_type_id) : '',
    purity_id: seed?.purity_id ? String(seed.purity_id) : '',
    weight_grams: '',
    refined_weight_grams: '',
    remarks: '',
  });
  const [refinedEdited, setRefinedEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const oldGoldAvailable = findRawStockWeight(rawStocks, form.metal_type_id, null, 'old_gold_unverified');
  const currentRawAvailable =
    form.metal_type_id && form.purity_id
      ? findRawStockWeight(rawStocks, form.metal_type_id, form.purity_id, 'raw_gold')
      : null;

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        source_mode: form.source_mode,
        metal_type_id: Number(form.metal_type_id),
        purity_id: Number(form.purity_id),
        weight_grams: Number(form.weight_grams),
        remarks: form.remarks.trim() || null,
      };
      if (form.source_mode === 'melt_old_gold' && form.refined_weight_grams) {
        payload.refined_weight_grams = Number(form.refined_weight_grams);
      }
      await manufacturingApi.addRawStock(payload);
      toast(form.source_mode === 'melt_old_gold' ? 'Old gold refined into raw bullion stock' : 'Raw bullion stock added');
      onSaved();
    } catch (err) {
      toast(getErrorMessage(err, 'Failed to update raw metal stock'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Add Raw Bullion Stock" onClose={onClose} maxWidth="max-w-md">
      <form onSubmit={submit} className="grid grid-cols-2 gap-3.5">
        <div className="col-span-2">
          <label className="form-label">Stock Source *</label>
          <div className="grid grid-cols-2 gap-2">
            {[
              { value: 'direct', label: 'Direct Bullion / Opening' },
              { value: 'melt_old_gold', label: 'Refine Old Gold' },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => set('source_mode', opt.value)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                  form.source_mode === opt.value
                    ? 'border-ink bg-ink text-white'
                    : 'border-slate-200 bg-white text-ink hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="form-label">Metal *</label>
          <select
            required
            value={form.metal_type_id}
            onChange={(e) => {
              set('metal_type_id', e.target.value);
              set('purity_id', '');
            }}
            className="form-input"
          >
            <option value="">Select</option>
            {toArray(metalTypes).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>

        <div>
          <label className="form-label">Target Purity *</label>
          <select required value={form.purity_id} onChange={(e) => set('purity_id', e.target.value)} className="form-input">
            <option value="">Select</option>
            {toArray(purities)
              .filter((p) => String(p.metal_type_id) === String(form.metal_type_id))
              .map((p) => <option key={p.id} value={p.id}>{p.karat_label}</option>)}
          </select>
        </div>

        {form.metal_type_id && (
          <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-ink-soft">
            {form.source_mode === 'melt_old_gold' ? (
              <span>
                Unverified Old Gold available:{' '}
                <strong className="font-mono text-ink">{oldGoldAvailable.toFixed(3)} g</strong>
              </span>
            ) : currentRawAvailable !== null ? (
              <span>
                Current Raw Stock:{' '}
                <strong className="font-mono text-ink">{currentRawAvailable.toFixed(3)} g</strong>
              </span>
            ) : (
              <span>Select target purity to view current raw bullion balance.</span>
            )}
          </div>
        )}

        <div className={form.source_mode === 'melt_old_gold' ? '' : 'col-span-2'}>
          <label className="form-label">
            {form.source_mode === 'melt_old_gold' ? 'Old Gold Used (g) *' : 'Weight Added (g) *'}
          </label>
          <input
            required
            type="number"
            step="0.001"
            min="0.001"
            max={form.source_mode === 'melt_old_gold' && oldGoldAvailable > 0 ? oldGoldAvailable : undefined}
            value={form.weight_grams}
            onChange={(e) => {
              const val = e.target.value;
              setForm((f) => ({
                ...f,
                weight_grams: val,
                refined_weight_grams: refinedEdited ? f.refined_weight_grams : val,
              }));
            }}
            className="form-input font-mono"
            placeholder="e.g. 25.000"
          />
        </div>

        {form.source_mode === 'melt_old_gold' && (
          <div>
            <label className="form-label">Refined Yield (g) *</label>
            <input
              required
              type="number"
              step="0.001"
              min="0.001"
              value={form.refined_weight_grams}
              onChange={(e) => {
                setRefinedEdited(true);
                set('refined_weight_grams', e.target.value);
              }}
              className="form-input font-mono"
              placeholder="e.g. 24.500"
            />
          </div>
        )}

        <div className="col-span-2">
          <label className="form-label">Remarks</label>
          <input
            type="text"
            value={form.remarks}
            onChange={(e) => set('remarks', e.target.value)}
            className="form-input"
            placeholder={form.source_mode === 'melt_old_gold' ? 'e.g. Melted from exchange lot' : 'e.g. Opening bullion / supplier bar'}
          />
        </div>

        <div className="col-span-2 flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Save Stock</Button>
        </div>
      </form>
    </Modal>
  );
}

function IssueForm({ goldsmiths, items, purities, metalTypes, rawStocks, initialForm, onOpenAddStock, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(initialForm || EMPTY_ISSUE_FORM);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const hasSelection = Boolean(form.metal_type_id && form.purity_id);
  const availableWeight = hasSelection ? findRawStockWeight(rawStocks, form.metal_type_id, form.purity_id, 'raw_gold') : 0;
  const requestedWeight = Number(form.weight_issued || 0);
  const insufficient = hasSelection && (availableWeight <= 0 || (requestedWeight > 0 && requestedWeight > availableWeight));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await manufacturingApi.issue(cleanPayload(form));
      toast('Raw gold issued to goldsmith');
      onSaved();
    } catch (err) {
      toast(getErrorMessage(err, 'Failed to issue raw metal'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Issue Raw Metal to Goldsmith" onClose={onClose} maxWidth="max-w-md">
      <form onSubmit={submit} className="grid grid-cols-2 gap-3.5">
        <div className="col-span-2">
          <label className="form-label">Goldsmith / Karigar *</label>
          <select required value={form.goldsmith_id} onChange={(e) => set('goldsmith_id', e.target.value)} className="form-input">
            <option value="">Select goldsmith</option>
            {toArray(goldsmiths).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </div>
        <div className="col-span-2">
          <label className="form-label">Target Item / Style</label>
          <select value={form.item_id} onChange={(e) => set('item_id', e.target.value)} className="form-input">
            <option value="">Bespoke / link at receipt</option>
            {toArray(items).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </div>
        <div>
          <label className="form-label">Metal *</label>
          <select
            required
            value={form.metal_type_id}
            onChange={(e) => {
              set('metal_type_id', e.target.value);
              set('purity_id', '');
            }}
            className="form-input"
          >
            <option value="">Select</option>
            {toArray(metalTypes).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </div>
        <div>
          <label className="form-label">Purity *</label>
          <select required value={form.purity_id} onChange={(e) => set('purity_id', e.target.value)} className="form-input">
            <option value="">Select</option>
            {toArray(purities)
              .filter((p) => String(p.metal_type_id) === String(form.metal_type_id))
              .map((p) => <option key={p.id} value={p.id}>{p.karat_label}</option>)}
          </select>
        </div>
        {hasSelection && (
          <div
            className={`col-span-2 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
              insufficient
                ? 'border-amber-300 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <span>
              Available Raw Stock:{' '}
              <strong className="font-mono">{availableWeight.toFixed(3)} g</strong>
            </span>
            <button
              type="button"
              onClick={() => onOpenAddStock(form)}
              className="font-semibold underline hover:no-underline"
            >
              + Add Raw Stock
            </button>
          </div>
        )}
        <div>
          <label className="form-label">Weight Issued (g) *</label>
          <input required type="number" step="0.001" min="0.001" value={form.weight_issued} onChange={(e) => set('weight_issued', e.target.value)} className="form-input font-mono" />
        </div>
        <div>
          <label className="form-label">Expected Date</label>
          <input type="date" value={form.expected_completion_date} onChange={(e) => set('expected_completion_date', e.target.value)} className="form-input" />
        </div>
        <div className="col-span-2 flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Issue Metal</Button>
        </div>
      </form>
    </Modal>
  );
}

function ReceiveForm({ order, items, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({
    item_id: order.item_id || '',
    weight_received: '',
    stone_weight_added: 0,
    labour_charges: 0,
    other_charges: 0,
    pieces_count: 1,
  });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const wastagePreview = Math.max(
    0,
    Number(order.weight_issued || 0) - (Number(form.weight_received) || 0) - (Number(form.stone_weight_added) || 0)
  );

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await manufacturingApi.receive(order.id, cleanPayload(form));
      toast(`Received — real wastage: ${res.wastage_weight}g`);
      onSaved();
    } catch (err) {
      toast(getErrorMessage(err, 'Failed to receive finished pieces'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Receive Finished Pieces" subtitle={`Order ${order.order_no} — issued ${Number(order.weight_issued).toFixed(3)}g`} onClose={onClose} maxWidth="max-w-md">
      <form onSubmit={submit} className="grid grid-cols-2 gap-3.5">
        {!order.item_id && (
          <div className="col-span-2">
            <label className="form-label">Target Catalog Item (optional for pieces)</label>
            <select value={form.item_id} onChange={(e) => set('item_id', e.target.value)} className="form-input">
              <option value="">None (ledger only)</option>
              {toArray(items).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className="form-label">Weight Received (g) *</label>
          <input required type="number" step="0.001" min="0.001" value={form.weight_received} onChange={(e) => set('weight_received', e.target.value)} className="form-input font-mono" />
        </div>
        <div>
          <label className="form-label">Stone Weight Added (g)</label>
          <input type="number" step="0.001" min="0" value={form.stone_weight_added} onChange={(e) => set('stone_weight_added', e.target.value)} className="form-input font-mono" />
        </div>
        <div>
          <label className="form-label">Labour Charges ₹</label>
          <input type="number" step="0.01" min="0" value={form.labour_charges} onChange={(e) => set('labour_charges', e.target.value)} className="form-input font-mono" />
        </div>
        <div>
          <label className="form-label">Pieces Created</label>
          <input type="number" min="1" value={form.pieces_count} onChange={(e) => set('pieces_count', e.target.value)} className="form-input font-mono" />
        </div>
        <div className="col-span-2 rounded-xl bg-surface-alt px-3 py-2 text-xs text-ink-soft">
          Calculated Real Wastage: <strong className="font-mono text-ink">{wastagePreview.toFixed(3)} g</strong>
        </div>
        <div className="col-span-2 flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Receive Stock</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function Manufacturing() {
  const [showIssue, setShowIssue] = useState(false);
  const [issueDraft, setIssueDraft] = useState(null);
  const [addStockModal, setAddStockModal] = useState(null);
  const [receiveOrder, setReceiveOrder] = useState(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const qc = useQueryClient();
  const ordersQ = useQuery({
    queryKey: ['manufacturing-orders', page, search, statusFilter],
    queryFn: () =>
      manufacturingApi.list({
        page,
        limit: 10,
        search: search || undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
      }),
  });
  const rawStockQ = useQuery({ queryKey: ['raw-metal-stock'], queryFn: () => manufacturingApi.rawStock() });
  const goldsmithsQ = useQuery({ queryKey: ['goldsmiths'], queryFn: () => goldsmithsApi.list({ limit: 100 }) });
  const itemsQ = useQuery({ queryKey: ['items-all'], queryFn: () => itemsApi.list({ limit: 200 }) });
  const puritiesQ = useQuery({ queryKey: ['purities'], queryFn: () => puritiesApi.list({ limit: 100 }) });
  const metalTypesQ = useQuery({ queryKey: ['metal-types'], queryFn: () => metalTypesApi.list() });

  const orders = toArray(ordersQ.data);
  const rawStocks = toArray(rawStockQ.data);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['manufacturing-orders'] });
    qc.invalidateQueries({ queryKey: ['raw-metal-stock'] });
    qc.invalidateQueries({ queryKey: ['pieces'] });
  };

  const openIssueModal = (draft = null) => {
    setIssueDraft(draft);
    setShowIssue(true);
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        icon={Hammer}
        title="Manufacturing & Goldsmith Orders"
        subtitle="Issue raw bullion to karigars & receive finished barcoded pieces with real wastage accounting"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={<Coins size={16} />} onClick={() => setAddStockModal({ source_mode: 'direct' })}>
              Add Raw Stock
            </Button>
            <Button icon={<Plus size={16} />} onClick={() => openIssueModal(null)}>Issue Raw Gold</Button>
          </div>
        }
      />

      <Card
        title="Branch Raw Metal Balances"
        actions={
          <Button size="xs" variant="secondary" icon={<Scale size={14} />} onClick={() => setAddStockModal({ source_mode: 'direct' })}>
            + Stock Entry
          </Button>
        }
      >
        {rawStocks.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-soft">
            <span>No raw metal balances recorded yet. Add bullion stock before issuing metal to goldsmiths.</span>
            <Button size="xs" onClick={() => setAddStockModal({ source_mode: 'direct' })}>Add Raw Stock</Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {rawStocks.map((s) => (
              <div
                key={s.id}
                className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs ${
                  s.bucket === 'raw_gold'
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : 'border-amber-200 bg-amber-50/70'
                }`}
              >
                <div>
                  <div className="font-semibold text-ink">
                    {s.metal_name} {s.karat_label || '(Unverified Old Gold)'}
                  </div>
                  <div className="text-[11px] text-ink-soft">
                    {s.bucket === 'raw_gold' ? 'Raw Bullion (Issuable)' : 'Old Gold Exchange Pool'}
                  </div>
                </div>
                <span className="font-mono text-sm font-bold text-ink">
                  {Number(s.weight_on_hand || 0).toFixed(3)} g
                </span>
                {s.bucket === 'old_gold_unverified' && Number(s.weight_on_hand) > 0 && (
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() =>
                      setAddStockModal({
                        source_mode: 'melt_old_gold',
                        metal_type_id: s.metal_type_id,
                      })
                    }
                  >
                    Refine
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {ordersQ.isError && <ErrorBanner error={ordersQ.error} onRetry={ordersQ.refetch} />}

      <Card title="Manufacturing Orders">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { value: 'all', label: 'All' },
              { value: 'issued', label: 'Issued' },
              { value: 'partially_received', label: 'Partial' },
              { value: 'completed', label: 'Completed' },
            ].map((opt) => (
              <Button
                key={opt.value}
                size="sm"
                variant={statusFilter === opt.value ? 'primary' : 'secondary'}
                onClick={() => { setStatusFilter(opt.value); setPage(1); }}
              >
                {opt.label}
              </Button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input
              placeholder="Search order # or goldsmith…"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="form-input pl-9"
            />
          </div>
        </div>
        {ordersQ.isLoading ? (
          <LoadingBlock label="Loading manufacturing orders…" />
        ) : orders.length === 0 ? (
          <EmptyState icon={Hammer} title="No manufacturing orders yet" description="Issue raw metal to a goldsmith to start production tracking." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Goldsmith</th>
                  <th>Issue Date</th>
                  <th className="text-right">Issued (g)</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="font-mono text-xs font-semibold text-ink">{o.order_no}</td>
                    <td className="font-medium">{o.goldsmith_name}</td>
                    <td className="text-xs text-ink-soft">{o.issue_date || '—'}</td>
                    <td className="text-right font-mono font-semibold">{Number(o.weight_issued).toFixed(3)}</td>
                    <td>
                      <Badge variant={o.status === 'completed' ? 'success' : 'warning'}>
                        {String(o.status || '').replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="text-right">
                      {o.status !== 'completed' && (
                        <Button size="xs" variant="secondary" onClick={() => setReceiveOrder(o)}>Receive</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4">
          <Pagination page={page} totalPages={ordersQ.data?.total_pages || 1} total={ordersQ.data?.total} limit={10} onPageChange={setPage} />
        </div>
      </Card>

      {showIssue && (
        <IssueForm
          goldsmiths={toArray(goldsmithsQ.data)}
          items={toArray(itemsQ.data)}
          purities={toArray(puritiesQ.data)}
          metalTypes={toArray(metalTypesQ.data)}
          rawStocks={rawStocks}
          initialForm={issueDraft}
          onOpenAddStock={(currentDraft) => {
            setShowIssue(false);
            setIssueDraft(currentDraft);
            setAddStockModal({
              source_mode: 'direct',
              metal_type_id: currentDraft.metal_type_id,
              purity_id: currentDraft.purity_id,
              returnToIssue: true,
            });
          }}
          onClose={() => {
            setShowIssue(false);
            setIssueDraft(null);
          }}
          onSaved={() => {
            setShowIssue(false);
            setIssueDraft(null);
            refresh();
          }}
        />
      )}
      {addStockModal && (
        <AddRawStockModal
          metalTypes={toArray(metalTypesQ.data)}
          purities={toArray(puritiesQ.data)}
          rawStocks={rawStocks}
          seed={addStockModal}
          onClose={() => {
            const reopen = addStockModal.returnToIssue;
            setAddStockModal(null);
            if (reopen) setShowIssue(true);
          }}
          onSaved={() => {
            const reopen = addStockModal.returnToIssue;
            setAddStockModal(null);
            refresh();
            if (reopen) setShowIssue(true);
          }}
        />
      )}
      {receiveOrder && (
        <ReceiveForm
          order={receiveOrder}
          items={toArray(itemsQ.data)}
          onClose={() => setReceiveOrder(null)}
          onSaved={() => { setReceiveOrder(null); refresh(); }}
        />
      )}
    </div>
  );
}
