// FILE: src/app/print/receipt/[id]/page.tsx
'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { applyDiscount } from '@/lib/pricing';
import { offlineDb } from '@/lib/offlineDb';
import { ReceiptHeader, ReceiptFooter } from '@/components/print/ReceiptBrand';

const money = (n: unknown) => `Rs. ${Math.round(Number(n) || 0).toLocaleString()}`;

function Receipt() {
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('orders').select('*').eq('id', id).maybeSingle();
      if (data) {
        const res = await supabase.from('order_items').select('*').eq('order_id', id);
        if (res.error) return setError('Could not load the items. Refresh to try again.');
        const rows = res.data || [];
        const menu = await supabase
          .from('menu_items')
          .select('id, base_price, description, item_variants(label, price)')
          .in('id', rows.map((r) => r.menu_item_id).filter(Boolean));
        setOrder(data);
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
      setOrder(local);
      setItems(local.items);
    })();
  }, [id]);

  if (error) return <p className="p-4 text-sm">{error}</p>;
  if (!order) return <p className="p-4 text-sm">Loading receipt...</p>;

  const saved =
    items.reduce((sum, it) => sum + (it.saved || 0), 0) + (Number(order.discount_amount) || 0);

  const Row = ({ label, value }: { label: string; value: string }) => (
    <div className="flex justify-between gap-2">
      <span>{label}</span>
      <span className="shrink-0">{value}</span>
    </div>
  );

  return (
    <div className="mx-auto w-[72mm] bg-white p-2 font-mono text-[12px] text-black">
      <style>{`@page { size: 80mm auto; margin: 0 } @media print { .no-print { display: none } }`}</style>

      <ReceiptHeader
        receiptNumber={order.receipt_number}
        dateText={new Date(order.created_at).toLocaleString()}
      />

      <div className="my-2 border-t border-dashed border-black pt-2">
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
        {Number(order.discount_amount) > 0 && (
          <Row label="Discount" value={`- ${money(order.discount_amount)}`} />
        )}
        {Number(order.service_charge) > 0 && (
          <Row label="Service charge" value={money(order.service_charge)} />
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
        className="no-print mt-3 w-full rounded bg-black py-2 text-white"
      >
        Print receipt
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