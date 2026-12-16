'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { offlineDb } from '@/lib/offlineDb';

export default function EditDetails({ order }: { order: any }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState(order.customer_name || '');
  const [phone, setPhone] = useState(order.customer_phone || '');
  const [address, setAddress] = useState(order.delivery_address || '');
  const [serviceCharge, setServiceCharge] = useState(String(order.service_charge || 0));
  const [discount, setDiscount] = useState(String(order.discount_amount || 0));
  const [fee, setFee] = useState(String(order.delivery_fee || 0));
  const [error, setError] = useState('');

  const delivery = order.order_type === 'delivery';
  const unpaid = order.payment_status !== 'paid';

  const save = async () => {
    setSaving(true);
    setError('');

    const changes: Record<string, unknown> = {
      customer_name: name.trim() || null,
      customer_phone: phone.trim() || null,
    };

    if (delivery) {
      changes.delivery_address = address.trim() || null;
    }

    if (unpaid) {
      const newService = Math.max(0, Math.round(Number(serviceCharge) || 0));
      const newDiscount = Math.max(0, Math.round(Number(discount) || 0));
      const newFee = delivery ? Math.max(0, Math.round(Number(fee) || 0)) : Number(order.delivery_fee || 0);

      const subtotal = Number(order.subtotal || 0);
      const tax = Number(order.tax_amount || 0);

      changes.service_charge = newService;
      changes.discount_amount = newDiscount;
      if (delivery) {
        changes.delivery_fee = newFee;
      }
      changes.total_amount = Math.max(0, Math.round(subtotal - newDiscount + newService + newFee + tax));
    }

    const online = typeof navigator === 'undefined' ? true : navigator.onLine;
    if (online) {
      const { data, error: updateError } = await supabase
        .from('orders')
        .update(changes)
        .eq('id', order.id)
        .select('id');

      if (updateError || !data?.length) {
        setSaving(false);
        return setError(updateError?.message || 'Could not save this order.');
      }
    }

    const existingLocal = await offlineDb.local_orders.get(order.id);
    if (existingLocal) {
      await offlineDb.local_orders.update(order.id, changes as any);
    }

    window.location.reload();
  };

  const field = (label: string, value: string, set: (v: string) => void, type = 'text') => (
    <label className="block text-xs font-semibold">
      <span className="mb-0.5 block">{label}</span>
      <input
        type={type}
        min={type === 'number' ? '0' : undefined}
        step={type === 'number' ? '1' : undefined}
        value={value}
        onChange={(e) => set(e.target.value)}
        className="w-full rounded border border-black px-2 py-1 text-xs"
      />
    </label>
  );

  return (
    <div className="no-print mt-2 space-y-2">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full rounded border border-black py-2 text-xs font-bold"
      >
        {open ? 'Cancel' : 'Edit details & charges'}
      </button>
      {open && (
        <div className="space-y-2 rounded border border-black p-2">
          {field('Name', name, setName)}
          {field('Phone', phone, setPhone)}
          {delivery && field('Address', address, setAddress)}
          {unpaid && (
            <div className="grid grid-cols-2 gap-2">
              {field('Service charge', serviceCharge, setServiceCharge, 'number')}
              {field('Discount', discount, setDiscount, 'number')}
              {delivery && field('Delivery fee', fee, setFee, 'number')}
            </div>
          )}
          {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
          <button
            type="button"
            disabled={saving}
            onClick={save}
            className="w-full rounded bg-black py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      )}
    </div>
  );
}