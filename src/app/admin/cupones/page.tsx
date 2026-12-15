'use client';

import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Edit2, Loader2, Plus, Save, Ticket, Trash2, X } from 'lucide-react';
import type { SerializedCoupon } from '@/lib/coupons';
import { formatPrice } from '@/lib/utils';

const emptyForm = {
  code: '',
  description: '',
  discountType: 'PERCENTAGE' as SerializedCoupon['discountType'],
  discountValue: '',
  minPurchase: '',
  maxUses: '',
  startDate: '',
  endDate: '',
  isActive: true,
};

const toNumber = (value: string) => (value === '' ? null : Number(value));
const toText = (value: number | null) => (value === null ? '' : String(value));
const showDay = (day: string) => day.split('-').reverse().join('/');

async function send(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'No se pudo completar la operacion');
  return data;
}

function describe(coupon: SerializedCoupon) {
  const parts = [
    coupon.discountType === 'PERCENTAGE'
      ? `${coupon.discountValue}% de descuento`
      : `${formatPrice(coupon.discountValue)} de descuento`,
  ];
  if (coupon.minPurchase) parts.push(`compra minima ${formatPrice(coupon.minPurchase)}`);
  if (coupon.startDate) parts.push(`desde ${showDay(coupon.startDate)}`);
  if (coupon.endDate) parts.push(`hasta ${showDay(coupon.endDate)}`);
  return parts.join(' · ');
}

export default function CuponesPage() {
  const [coupons, setCoupons] = useState<SerializedCoupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<SerializedCoupon | null>(null);
  const [form, setForm] = useState(emptyForm);

  const fetchCoupons = useCallback(async () => {
    try {
      setCoupons((await send('/api/admin/coupons', 'GET')).coupons);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCoupons();
  }, [fetchCoupons]);

  const openModal = (coupon?: SerializedCoupon) => {
    setEditing(coupon ?? null);
    setForm(
      coupon
        ? {
            code: coupon.code,
            description: coupon.description ?? '',
            discountType: coupon.discountType,
            discountValue: String(coupon.discountValue),
            minPurchase: toText(coupon.minPurchase),
            maxUses: toText(coupon.maxUses),
            startDate: coupon.startDate ?? '',
            endDate: coupon.endDate ?? '',
            isActive: coupon.isActive,
          }
        : emptyForm
    );
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const body = {
      ...(!editing && { code: form.code }),
      description: form.description || null,
      discountType: form.discountType,
      discountValue: Number(form.discountValue),
      minPurchase: toNumber(form.minPurchase),
      maxUses: toNumber(form.maxUses),
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      isActive: form.isActive,
    };

    try {
      if (editing) await send(`/api/admin/coupons/${editing.id}`, 'PUT', body);
      else await send('/api/admin/coupons', 'POST', body);
      await fetchCoupons();
      setShowModal(false);
      toast.success('Cupon guardado');
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (coupon: SerializedCoupon) => {
    if (!confirm(`¿Eliminar el cupon ${coupon.code}?`)) return;
    try {
      await send(`/api/admin/coupons/${coupon.id}`, 'DELETE');
      await fetchCoupons();
      toast.success('Cupon eliminado');
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const field = (name: keyof typeof emptyForm) => ({
    id: `coupon-${name}`,
    value: String(form[name]),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm({ ...form, [name]: e.target.value }),
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-8 h-8 animate-spin text-accent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Cupones</h1>
          <p className="text-accent-muted text-sm mt-1">
            No se suman al descuento por transferencia o efectivo: se aplica el mayor
          </p>
        </div>
        <button onClick={() => openModal()} className="btn-primary">
          <Plus className="w-5 h-5" />
          Nuevo cupon
        </button>
      </div>

      <div className="card">
        {coupons.length === 0 ? (
          <div className="text-center py-12">
            <Ticket className="w-12 h-12 mx-auto text-accent-muted mb-4" />
            <p className="text-accent-muted">No hay cupones creados</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {coupons.map((coupon) => (
              <div key={coupon.id} className="flex items-center gap-4 p-4 hover:bg-surface/50">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-mono font-medium truncate">{coupon.code}</h3>
                    {!coupon.isActive && (
                      <span className="px-2 py-0.5 bg-warning/20 text-warning text-xs rounded">
                        Inactivo
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-accent-muted">{describe(coupon)}</p>
                  {coupon.description && (
                    <p className="text-xs text-accent-muted mt-1">{coupon.description}</p>
                  )}
                </div>
                <p className="text-sm text-accent-muted whitespace-nowrap">
                  {coupon.usedCount}
                  {coupon.maxUses !== null && ` / ${coupon.maxUses}`} usos
                </p>
                <button
                  onClick={() => openModal(coupon)}
                  className="p-2 hover:bg-surface rounded-lg transition-colors"
                  aria-label={`Editar ${coupon.code}`}
                >
                  <Edit2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDelete(coupon)}
                  className="p-2 hover:bg-error/20 text-error rounded-lg transition-colors"
                  aria-label={`Eliminar ${coupon.code}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => setShowModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="coupon-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-background border border-border rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between p-6 border-b border-border">
              <h2 id="coupon-title" className="font-display text-xl font-semibold">
                {editing ? `Editar ${editing.code}` : 'Nuevo cupon'}
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="p-2 hover:bg-surface rounded-lg"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {!editing && (
                <div className="input-group">
                  <label htmlFor="coupon-code" className="input-label">
                    Codigo
                  </label>
                  <input
                    type="text"
                    {...field('code')}
                    placeholder="VERANO20"
                    className="uppercase"
                    required
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div className="input-group">
                  <label htmlFor="coupon-discountType" className="input-label">
                    Tipo
                  </label>
                  <select {...field('discountType')}>
                    <option value="PERCENTAGE">Porcentaje</option>
                    <option value="FIXED">Monto fijo</option>
                  </select>
                </div>
                <div className="input-group">
                  <label htmlFor="coupon-discountValue" className="input-label">
                    Descuento ({form.discountType === 'PERCENTAGE' ? '%' : '$'})
                  </label>
                  <input type="number" min="0" step="any" {...field('discountValue')} required />
                </div>
                <div className="input-group">
                  <label htmlFor="coupon-minPurchase" className="input-label">
                    Compra minima ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    {...field('minPurchase')}
                    placeholder="Sin minimo"
                    required={form.discountType === 'FIXED'}
                  />
                </div>
                <div className="input-group">
                  <label htmlFor="coupon-maxUses" className="input-label">
                    Limite de usos
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    {...field('maxUses')}
                    placeholder="Sin limite"
                  />
                </div>
                <div className="input-group">
                  <label htmlFor="coupon-startDate" className="input-label">
                    Desde
                  </label>
                  <input type="date" {...field('startDate')} />
                </div>
                <div className="input-group">
                  <label htmlFor="coupon-endDate" className="input-label">
                    Hasta (inclusive)
                  </label>
                  <input type="date" {...field('endDate')} />
                </div>
              </div>
              <div className="input-group">
                <label htmlFor="coupon-description" className="input-label">
                  Nota interna
                </label>
                <input type="text" maxLength={200} {...field('description')} />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="w-4 h-4 rounded border-border"
                />
                Cupon activo
              </label>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="btn-secondary flex-1"
                >
                  Cancelar
                </button>
                <button type="submit" disabled={saving} className="btn-primary flex-1">
                  {saving ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Save className="w-5 h-5" />
                  )}
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
