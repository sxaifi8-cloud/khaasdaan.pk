// FILE: src/app/print/receipt/[id]/page.tsx
'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Printer, Save, Calculator } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { applyDiscount } from '@/lib/pricing';
import { offlineDb } from '@/lib/offlineDb';
import { ReceiptHeader, ReceiptFooter } from '@/components/print/ReceiptBrand';

const money = (n: unknown) => `Rs. ${Math.round(Number(n) || 0).toLocaleString()}`;

function computeTotal(
  subtotal: unknown,
  discount: unknown,
  serviceCharge: unknown,
  deliveryFee: unknown,
  tax: unknown
): number {
  const raw =
    Number(subtotal || 0) -
    Number(discount || 0) +
    Number(serviceCharge || 0) +
    Number(deliveryFee || 0) +
    Number(tax || 0);
  return Math.max(0, Math.round(raw));
}

function Receipt() {
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [isLocal, setIsLocal] = useState(false);

  // Editable charges (hidden when printing)
  const [serviceChargeInput, setServiceChargeInput] = useState('0');
  const [discountInput, setDiscountInput] = useState('0');
  const [deliveryFeeInput, setDeliveryFeeInput] = useState('0');
  const [totalInput, setTotalInput] = useState('0');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const syncInputs = (ord: any) => {
    setServiceChargeInput(String(Number(ord?.service_charge || 0)));
    setDiscountInput(String(Number(ord?.discount_amount || 0)));
    setDeliveryFeeInput(String(Number(ord?.delivery_fee || 0)));
    setTotalInput(String(Number(ord?.total_amount || 0)));
  };

  useEffect(() => {
    if (!id) return;
    (async () => {
      const { data } = await supabase.from('orders').select('*').eq('id', id).maybeSingle();
      if (data) {
        setIsLocal(false);
        const res = await supabase.from('order_items').select('*').eq('order_id', id);
        if (res.error) return setError('Could not load the items. Refresh to try again.');
        const rows = res.data || [];
        const menu = await supabase
          .from('menu_items')
          .select('id, base_price, description, item_variants(label, price)')
          .in('id', rows.map((r) => r.menu_item_id).filter(Boolean));
        setOrder(data);
        syncInputs(data);
        setItems(
          rows.map((r) => {
            const m: any = menu.data?.find((x) => x.id === r.menu_item_id);
            if (!m) return r;
            // Weighed items are saved as e.g. "700 g @ Rs. 1599/kg"
            const grams = r.variant_name?.match(/^(\d+) g @/)?.[1];
            const v = m.item_variants?.find((x: any) =>
              grams ? /per\s*kg/i.test(x.label) : x.label === r.variant_name
            );
            const rate = Number(v ? v.price : m.base_price);
            const factor = grams ? Number(grams) / 1000 : 1;
            const list = Math.round(rate * factor);
            // Show a saving only when the charged price matches the menu discount
            const charged = Math.round(applyDiscount(rate, m.description) * factor);
            const saved =
              charged === Number(r.unit_price) ? (list - charged) * r.quantity : 0;
            return { ...r, saved };
          })
        );
        return;
      }

      const local = await offlineDb.local_orders.get(id);
      if (!local) return setError('Order not found.');
      setIsLocal(true);
      setOrder(local);
      syncInputs(local);
      setItems(local.items || []);
    })();
  }, [id]);

  if (error) return <p className="p-4 text-sm">{error}</p>;
  if (!order) return <p className="p-4 text-sm">Loading receipt...</p>;

  const isDineIn = order.receipt_series === 'dine_in' || order.order_type === 'dine_in';
  const waiterLabel =
    typeof order.waiter_name === 'string' && order.waiter_name.trim()
      ? order.waiter_name.trim()
      : null;

  const saved =
    items.reduce((sum, it) => sum + (it.saved || 0), 0) + (Number(order.discount_amount) || 0);

  const handleAutoTotal = () => {
    setTotalInput(
      String(
        computeTotal(
          order.subtotal,
          discountInput,
          serviceChargeInput,
          deliveryFeeInput,
          order.tax_amount
        )
      )
    );
    setStatusMsg(null);
  };

  const handleSaveCharges = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);

    const svc = Math.max(0, Number(serviceChargeInput || 0));
    const disc = Math.max(0, Number(discountInput || 0));
    const del = Math.max(0, Number(deliveryFeeInput || 0));
    const nextTotal =
      totalInput.trim() !== '' && !Number.isNaN(Number(totalInput))
        ? Math.max(0, Math.round(Number(totalInput)))
        : computeTotal(order.subtotal, disc, svc, del, order.tax_amount);

    try {
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (online && !isLocal) {
        const res = await supabase
          .from('orders')
          .update({
            service_charge: svc,
            discount_amount: disc,
            delivery_fee: del,
            total_amount: nextTotal,
          })
          .eq('id', order.id);

        if (res.error) {
          await supabase
            .from('orders')
            .update({
              service_charge: svc,
              discount_amount: disc,
              total_amount: nextTotal,
            })
            .eq('id', order.id);
        }
      }

      const existingLocal = await offlineDb.local_orders.get(order.id);
      if (existingLocal) {
        await offlineDb.local_orders.update(order.id, {
          service_charge: svc,
          discount_amount: disc,
          delivery_fee: del,
          total_amount: nextTotal,
          waiter_name: waiterLabel ?? existingLocal.waiter_name ?? null,
        });
      }

      const updatedOrder = {
        ...order,
        service_charge: svc,
        discount_amount: disc,
        delivery_fee: del,
        total_amount: nextTotal,
      };
      setOrder(updatedOrder);
      syncInputs(updatedOrder);
      setStatusMsg('Charges updated.');
    } catch {
      setStatusMsg('Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  const Row = ({ label, value }: { label: string; value: string }) => (
    <div className="flex justify-between gap-2">
      <span>{label}</span>
      <span className="shrink-0">{value}</span>
    </div>
  );

  return (
    <div className="mx-auto w-[72mm] bg-white p-2 font-mono text-[12px] text-black">
      <style>{`@page { size: 80mm auto; margin: 0 } @media print { .no-print { display: none } }`}</style>

      <form
        onSubmit={handleSaveCharges}
        className="no-print mb-3 space-y-2 rounded border border-slate-300 bg-slate-50 p-2 font-sans text-xs"
      >
        <div className="flex items-center justify-between font-bold text-slate-800">
          <span>Edit Charges</span>
          <span className="text-[11px] font-normal text-slate-500">
            Sub: {money(order.subtotal)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <label className="block">
            <span className="mb-0.5 block text-[11px] text-slate-600">Service charge</span>
            <input
              type="number"
              min="0"
              step="1"
              value={serviceChargeInput}
              onChange={(e) => {
                const v = e.target.value;
                setServiceChargeInput(v);
                setTotalInput(
                  String(
                    computeTotal(order.subtotal, discountInput, v, deliveryFeeInput, order.tax_amount)
                  )
                );
              }}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
            />
          </label>

          <label className="block">
            <span className="mb-0.5 block text-[11px] text-slate-600">Discount</span>
            <input
              type="number"
              min="0"
              step="1"
              value={discountInput}
              onChange={(e) => {
                const v = e.target.value;
                setDiscountInput(v);
                setTotalInput(
                  String(
                    computeTotal(order.subtotal, v, serviceChargeInput, deliveryFeeInput, order.tax_amount)
                  )
                );
              }}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
            />
          </label>

          <label className="block">
            <span className="mb-0.5 block text-[11px] text-slate-600">Delivery fee</span>
            <input
              type="number"
              min="0"
              step="1"
              value={deliveryFeeInput}
              onChange={(e) => {
                const v = e.target.value;
                setDeliveryFeeInput(v);
                setTotalInput(
                  String(
                    computeTotal(order.subtotal, discountInput, serviceChargeInput, v, order.tax_amount)
                  )
                );
              }}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
            />
          </label>

          <label className="block">
            <span className="mb-0.5 block text-[11px] text-slate-600">Total</span>
            <input
              type="number"
              min="0"
              step="1"
              value={totalInput}
              onChange={(e) => setTotalInput(e.target.value)}
              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={handleAutoTotal}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
          >
            <Calculator className="h-3 w-3" />
            <span>Auto Total</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-50"
          >
            <Save className="h-3 w-3" />
            <span>{saving ? 'Saving...' : 'Save'}</span>
          </button>
        </div>

        {statusMsg && (
          <p className="rounded bg-emerald-100 px-2 py-1 text-[11px] font-semibold text-emerald-900">
            {statusMsg}
          </p>
        )}
      </form>

      <ReceiptHeader
        receiptNumber={order.receipt_number}
        dateText={new Date(order.created_at).toLocaleString()}
      />

      <div className="my-2 border-t border-dashed border-black pt-2">
        {isDineIn && order.table_label && <p>Table: {order.table_label}</p>}
        {isDineIn && waiterLabel && <p>Waiter: {waiterLabel}</p>}
        {order.customer_name && <p>Customer: {order.customer_name}</p>}
        {order.customer_phone && <p>Phone: {order.customer_phone}</p>}
        {order.delivery_address && <p>Address: {order.delivery_address}</p>}
      </div>

      <div className="space-y-1 border-t border-dashed border-black py-2">
        {items.map((it) => (
          <div key={it.id}>
            <Row
              label={`${it.quantity} x ${it.item_name}${it.variant_name ? ` (${it.variant_name})` : ''}`}
              value={money(it.line_total ?? it.quantity * it.unit_price)}
            />
            {it.saved > 0 && (
              <p className="text-[10px] font-bold">
                Was {money(Number(it.line_total) + it.saved)}, you save {money(it.saved)}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-1 border-t border-dashed border-black py-2">
        <Row label="Subtotal" value={money(order.subtotal)} />
        {Number(order.service_charge) > 0 && (
          <Row label="Service charge" value={money(order.service_charge)} />
        )}
        {Number(order.discount_amount) > 0 && (
          <Row label="Discount" value={`- ${money(order.discount_amount)}`} />
        )}
        {Number(order.delivery_fee) > 0 && (
          <Row label="Delivery fee" value={money(order.delivery_fee)} />
        )}
        <div className="border-t border-black pt-1 text-sm font-bold">
          <Row label="Total" value={money(order.total_amount)} />
        </div>
        <p>{order.payment_status === 'paid' ? 'PAID' : 'UNPAID'}</p>
      </div>

      {saved > 0 && (
        <p className="my-2 border-2 border-black py-1 text-center text-sm font-black">
          YOU SAVED {money(saved)}
        </p>
      )}

      <ReceiptFooter />
      <button
        type="button"
        onClick={() => window.print()}
        className="no-print mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded bg-black py-2 text-white"
      >
        <Printer className="h-3.5 w-3.5" />
        <span>Print receipt</span>
      </button>
    </div>
  );
}

export default function ReceiptPage() {
  return (
    <Suspense fallback={<p className="p-4 text-sm">Loading receipt...</p>}>
      <Receipt />
    </Suspense>
  );
}