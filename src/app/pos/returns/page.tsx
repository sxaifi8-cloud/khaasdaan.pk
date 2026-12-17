'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

type Order = {
  id: string;
  receipt_series: string | null;
  receipt_number: string;
  customer_name: string | null;
  status: string | null;
  payment_status: string | null;
  subtotal: number;
  discount_amount: number | null;
  tax_amount: number | null;
  total_amount: number;
  created_at: string;
};

type Item = {
  id: string;
  item_name: string;
  variant_name: string | null;
  quantity: number;
  line_total: number;
};

export default function SaleReturnPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [returned, setReturned] = useState<Record<string, number>>({});
  const [qty, setQty] = useState<Record<string, number>>({});
  const [method, setMethod] = useState('cash');
  const [reason, setReason] = useState('');
  const [staff, setStaff] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function findBill(e: React.FormEvent) {
    e.preventDefault();
    const term = search.trim();
    if (!term) return;
    setBusy(true);
    setMessage('');
    setOrder(null);
    const { data, error } = await supabase
      .from('orders')
      .select('id, receipt_series, receipt_number, customer_name, status, payment_status, subtotal, discount_amount, tax_amount, total_amount, created_at')
      .ilike('receipt_number', `%${term}%`)
      .order('created_at', { ascending: false })
      .limit(10);
    setBusy(false);
    if (error) return setMessage(error.message);
    setOrders((data ?? []) as Order[]);
    if (!data?.length) setMessage('No bill found.');
  }

  async function openBill(selected: Order) {
    setMessage('');
    if (selected.status?.toLowerCase() === 'cancelled') return setMessage('This bill was cancelled.');
    if (['unpaid', 'pending'].includes(selected.payment_status?.toLowerCase() ?? '')) {
      return setMessage('This bill is not paid yet.');
    }
    setBusy(true);
    const { data, error } = await supabase
      .from('order_items')
      .select('id, item_name, variant_name, quantity, line_total')
      .eq('order_id', selected.id);
    if (error) {
      setBusy(false);
      return setMessage(error.message);
    }
    const list = (data ?? []) as Item[];
    const { data: old, error: oldError } = await supabase
      .from('sale_return_items')
      .select('order_item_id, quantity')
      .in('order_item_id', list.map((i) => i.id));
    setBusy(false);
    if (oldError) return setMessage(oldError.message);

    const done: Record<string, number> = {};
    for (const row of old ?? []) {
      done[row.order_item_id] = (done[row.order_item_id] ?? 0) + Number(row.quantity);
    }
    setReturned(done);
    setItems(list);
    setQty({});
    setReason('');
    setOrder(selected);
  }

  const itemsTotal = items.reduce(
    (sum, i) => sum + (Number(i.line_total) / i.quantity) * (qty[i.id] ?? 0),
    0,
  );
  const factor =
    order && Number(order.subtotal) > 0
      ? (Number(order.subtotal) - Number(order.discount_amount ?? 0) + Number(order.tax_amount ?? 0)) /
        Number(order.subtotal)
      : 1;
  const refund = Math.round(itemsTotal * factor);

  async function saveReturn() {
    if (!order) return;
    const lines = items
      .filter((i) => (qty[i.id] ?? 0) > 0)
      .map((i) => ({ order_item_id: i.id, quantity: qty[i.id] }));
    if (!navigator.onLine) return setMessage('Internet is required for returns.');
    if (!lines.length) return setMessage('Select at least one item.');
    if (!reason.trim()) return setMessage('Enter a reason.');
    if (!staff.trim()) return setMessage('Enter your name.');
    if (!window.confirm(`Refund Rs ${refund} by ${method}?`)) return;

    setBusy(true);
    setMessage('');
    const { data, error } = await supabase.rpc('create_sale_return', {
      p_order_id: order.id,
      p_items: lines,
      p_refund_method: method,
      p_reason: reason,
      p_processed_by: staff.trim(),
    });
    if (error) {
      setBusy(false);
      return setMessage(error.message);
    }
    router.push(`/print/return/${data}`);
  }

  const box = 'w-full rounded border border-gray-300 bg-white p-2 text-black';

  return (
    <main className="mx-auto min-h-screen max-w-3xl space-y-4 bg-white p-4 text-black">
      <h1 className="text-2xl font-bold">Sale Return</h1>

      <form onSubmit={findBill} className="flex gap-2">
        <input className={box} placeholder="Receipt number" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="rounded bg-black px-4 text-white disabled:opacity-50" disabled={busy}>Search</button>
      </form>

      {message && <p className="rounded bg-red-100 p-2 text-red-800">{message}</p>}

      {!order &&
        orders.map((o) => (
          <button key={o.id} onClick={() => openBill(o)} className="block w-full rounded border p-3 text-left">
            <b>{o.receipt_series} {o.receipt_number}</b> · Rs {o.total_amount}
            <span className="block text-sm text-gray-600">
              {new Date(o.created_at).toLocaleString('en-PK')} {o.customer_name}
            </span>
          </button>
        ))}

      {order && (
        <section className="space-y-3">
          <div className="flex justify-between">
            <b>Bill {order.receipt_series} {order.receipt_number}</b>
            <button className="underline" onClick={() => setOrder(null)}>Change bill</button>
          </div>

          {items.map((i) => {
            const left = i.quantity - (returned[i.id] ?? 0);
            return (
              <div key={i.id} className="flex items-center justify-between gap-3 border-b pb-2">
                <div>
                  {i.item_name} {i.variant_name && `(${i.variant_name})`}
                  <span className="block text-sm text-gray-600">
                    Sold {i.quantity} · Can return {left}
                  </span>
                </div>
                <input
                  type="number"
                  min={0}
                  max={left}
                  disabled={left <= 0}
                  className="w-20 rounded border p-2 disabled:bg-gray-100"
                  value={qty[i.id] ?? 0}
                  onChange={(e) =>
                    setQty({ ...qty, [i.id]: Math.max(0, Math.min(left, Math.floor(Number(e.target.value)))) })
                  }
                />
              </div>
            );
          })}

          <select className={box} value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="online">Online</option>
          </select>
          <input className={box} placeholder="Reason for return" value={reason} onChange={(e) => setReason(e.target.value)} />
          <input className={box} placeholder="Your name" value={staff} onChange={(e) => setStaff(e.target.value)} />

          <p className="text-xl font-bold">Refund: Rs {refund}</p>
          <button
            className="w-full rounded bg-red-700 p-3 font-bold text-white disabled:opacity-50"
            disabled={busy || itemsTotal <= 0}
            onClick={saveReturn}
          >
            {busy ? 'Saving...' : 'Save Return and Print'}
          </button>
        </section>
      )}
    </main>
  );
}