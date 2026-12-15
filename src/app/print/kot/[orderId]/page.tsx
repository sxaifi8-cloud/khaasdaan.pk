// FILE: app/print/kot/[orderId]/page.tsx
// Kitchen order ticket. One print job produces TWO slips:
//   1) KITCHEN COPY  - items, notes and stations (no prices)
//   2) COUNTER COPY  - same items with prices and totals, kept by the cashier/owner for audit
// Replace your existing app/print/kot/[orderId]/page.tsx with this file.

'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Printer, RotateCcw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { offlineDb } from '@/lib/offlineDb';

interface KotItem {
  id: string;
  item_name: string;
  variant_name: string | null;
  kitchen_station: string;
  quantity: number;
  unit_price?: number | null;
  line_total?: number | null;
  item_notes: string | null;
  kot_printed: boolean;
  kot_status: string;
}

interface KotOrder {
  id: string;
  receipt_series: 'dine_in' | 'online';
  receipt_number: string;
  channel: string;
  order_type: string;
  table_label: string | null;
  customer_name: string | null;
  customer_phone?: string | null;
  external_order_id: string | null;
  notes?: string | null;
  punched_by: string | null;
  subtotal?: number | null;
  discount_amount?: number | null;
  total_amount?: number | null;
  payment_status?: string | null;
  order_items: KotItem[];
}

const ORDER_FIELDS = `
  id,
  receipt_series,
  receipt_number,
  channel,
  order_type,
  table_label,
  customer_name,
  external_order_id,
  notes,
  punched_by,
  subtotal,
  discount_amount,
  total_amount,
  payment_status,
  order_items (
    id,
    item_name,
    variant_name,
    kitchen_station,
    quantity,
    unit_price,
    line_total,
    item_notes,
    kot_printed,
    kot_status
  )
`;

const ORDER_FIELDS_WITH_PHONE = ORDER_FIELDS.replace(
  'customer_name,',
  'customer_name,\n  customer_phone,'
);

const rs = (n: number) => `Rs. ${Math.round(n).toLocaleString()}`;

function PrintKotContent() {
  const params = useParams<{ orderId: string }>();
  const searchParams = useSearchParams();
  const orderId = params?.orderId;
  const reprintAll = searchParams.get('reprint') === '1';

  const [order, setOrder] = useState<KotOrder | null>(null);
  const [itemsToPrint, setItemsToPrint] = useState<KotItem[]>([]);
  const [isAddOn, setIsAddOn] = useState(false);
  const [printedAt, setPrintedAt] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const loadAndMarkKot = useCallback(async () => {
    if (!orderId) return;

    let typed: KotOrder | null = null;
    const localRecord = await offlineDb.local_orders.get(orderId);

    if (localRecord) {
      typed = {
        id: localRecord.id,
        receipt_series: localRecord.receipt_series,
        receipt_number: localRecord.receipt_number,
        channel: localRecord.channel,
        order_type: localRecord.order_type,
        table_label: localRecord.table_label,
        customer_name: localRecord.customer_name,
        customer_phone: null,
        external_order_id: localRecord.external_order_id || null,
        notes: null,
        punched_by: localRecord.punched_by,
        subtotal: localRecord.subtotal,
        discount_amount: localRecord.discount_amount,
        total_amount: localRecord.total_amount,
        payment_status: localRecord.payment_status,
        order_items: localRecord.items || [],
      };
    } else if (typeof navigator === 'undefined' || navigator.onLine) {
      // Try with customer_phone first; fall back if that column does not exist yet
      const withPhone = await supabase
        .from('orders')
        .select(ORDER_FIELDS_WITH_PHONE)
        .eq('id', orderId)
        .single();

      let rowData: unknown = withPhone.data;
      if (withPhone.error) {
        const withoutPhone = await supabase
          .from('orders')
          .select(ORDER_FIELDS)
          .eq('id', orderId)
          .single();
        rowData = withoutPhone.data;
      }

      if (rowData) {
        typed = rowData as KotOrder;
      }
    }

    if (typed) {
      const activeItems = (typed.order_items || []).filter((i) => i.kot_status !== 'cancelled');
      const unprintedItems = activeItems.filter((i) => !i.kot_printed);
      const alreadyHadPrinted = activeItems.some((i) => i.kot_printed);

      const selected = reprintAll || unprintedItems.length === 0 ? activeItems : unprintedItems;

      setOrder(typed);
      setItemsToPrint(selected);
      setIsAddOn(!reprintAll && unprintedItems.length > 0 && alreadyHadPrinted);

      if (unprintedItems.length > 0) {
        const unprintedIds = new Set(unprintedItems.map((i) => i.id));

        if (localRecord) {
          await offlineDb.local_orders.update(orderId, {
            items: (localRecord.items || []).map((it) =>
              unprintedIds.has(it.id) ? { ...it, kot_printed: true } : it
            ),
          });
        }

        if (typeof navigator === 'undefined' || navigator.onLine) {
          await supabase
            .from('order_items')
            .update({ kot_printed: true })
            .in('id', Array.from(unprintedIds));
        }
      }
    }
    setLoading(false);
  }, [orderId, reprintAll]);

  useEffect(() => {
    setPrintedAt(
      new Date().toLocaleString('en-PK', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    );
    loadAndMarkKot();
  }, [loadAndMarkKot]);

  if (loading) {
    return <div className="p-6 text-xs text-slate-600">Preparing Kitchen KOT...</div>;
  }

  if (!order) {
    return <div className="p-6 text-xs text-rose-600">Order not found for KOT.</div>;
  }

  const isDineIn = order.receipt_series === 'dine_in';
  const headerBanner = isDineIn
    ? isAddOn
      ? 'KOT - ADD-ON ITEMS (DINE-IN)'
      : 'KITCHEN ORDER TICKET (DINE-IN)'
    : order.order_type === 'takeaway'
    ? 'KOT - TAKEAWAY / COLLECTION'
    : `KOT - ONLINE (${order.channel.toUpperCase()})`;

  const titleLine = isDineIn
    ? order.table_label || 'DINE-IN'
    : order.customer_name || order.channel.toUpperCase();

  const itemsTotal = itemsToPrint.reduce(
    (sum, it) => sum + Number(it.line_total ?? Number(it.unit_price || 0) * it.quantity),
    0
  );
  const orderTotal = Number(order.total_amount ?? 0);
  const discount = Number(order.discount_amount ?? 0);
  const isPaid = order.payment_status === 'paid';

  const copyStrip = (label: string, no: number) => (
    <div className="mb-1.5 flex items-center justify-between border-b border-black pb-1 text-[10px] font-extrabold uppercase">
      <span>{label}</span>
      <span>Copy {no} of 2</span>
    </div>
  );

  const reprintStrip = reprintAll ? (
    <div className="mb-1.5 border-2 border-black py-0.5 text-center text-xs font-black tracking-widest">
      *** REPRINT ***
    </div>
  ) : null;

  const orderHeader = (
    <>
      <div className="mt-2 border-b-2 border-black pb-2 text-center">
        <div className="text-lg font-black tracking-tight">{titleLine}</div>
        <div className="text-xs font-bold">
          {order.receipt_number} {printedAt ? `• ${printedAt}` : ''}
        </div>
        {order.external_order_id && (
          <div className="text-xs font-bold">Ref: #{order.external_order_id}</div>
        )}
        {!isDineIn && order.customer_phone && (
          <div className="text-xs font-bold">Tel: {order.customer_phone}</div>
        )}
      </div>

      {order.notes && (
        <div className="border-b border-dashed border-black py-1.5 text-xs font-bold">
          ORDER NOTE: {order.notes}
        </div>
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-slate-200 p-4 print:bg-white print:p-0">
      <div className="mx-auto mb-4 flex w-[80mm] items-center justify-between gap-2 print:hidden">
        <a
          href={`/print/kot/${order.id}?reprint=1`}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reprint (marked)</span>
        </a>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>Print KOT (2 copies)</span>
        </button>
      </div>

      {/* ---------------- COPY 1: KITCHEN ---------------- */}
      <div className="mx-auto w-[80mm] bg-white p-3 font-mono text-black shadow print:break-after-page print:shadow-none">
        {copyStrip('Kitchen copy', 1)}
        {reprintStrip}

        <div className="border-2 border-black bg-black py-1.5 text-center text-xs font-extrabold tracking-wide text-white print:bg-white print:text-black">
          {headerBanner}
        </div>

        {orderHeader}

        <div className="space-y-2.5 py-2.5">
          {itemsToPrint.map((item) => (
            <div key={item.id} className="border-b border-dashed border-black pb-2">
              <div className="flex items-start gap-2 text-sm font-black leading-tight">
                <span className="rounded border-2 border-black px-1.5 py-0.5 text-base">
                  {item.quantity}x
                </span>
                <div className="flex-1">
                  <div>
                    {item.item_name}
                    {item.variant_name ? ` (${item.variant_name})` : ''}
                  </div>
                  <div className="text-[10px] font-bold uppercase">[{item.kitchen_station}]</div>
                </div>
              </div>

              {item.item_notes && (
                <div className="mt-1 pl-9 text-xs font-extrabold">&gt;&gt; {item.item_notes}</div>
              )}
            </div>
          ))}
        </div>

        <div className="pt-1 text-center text-[10px] font-bold">
          Punched by: {order.punched_by || 'Counter'} • KHAASDAAN KITCHEN
        </div>
        <div className="mt-1 text-center text-[10px] font-bold">
          {itemsToPrint.reduce((s, i) => s + i.quantity, 0)} item(s) on this slip
        </div>
      </div>

      <div className="mx-auto my-3 w-[80mm] text-center text-[10px] font-bold text-slate-500 print:hidden">
        - - - - - - - - cut here - - - - - - - -
      </div>

      {/* ---------------- COPY 2: COUNTER / AUDIT ---------------- */}
      <div className="mx-auto w-[80mm] bg-white p-3 font-mono text-black shadow print:shadow-none">
        {copyStrip('Counter copy - keep', 2)}
        {reprintStrip}

        <div className="border-2 border-black py-1.5 text-center text-xs font-extrabold tracking-wide">
          COUNTER COPY - FOR AUDIT
        </div>

        {orderHeader}

        <div className="space-y-1.5 py-2.5 text-xs">
          {itemsToPrint.map((item) => (
            <div key={item.id} className="border-b border-dashed border-black pb-1.5">
              <div className="flex items-start justify-between gap-2 font-bold">
                <span className="min-w-0 flex-1 break-words">
                  {item.quantity}x {item.item_name}
                  {item.variant_name ? ` (${item.variant_name})` : ''}
                </span>
                <span className="shrink-0">
                  {rs(Number(item.line_total ?? Number(item.unit_price || 0) * item.quantity))}
                </span>
              </div>
              {item.item_notes && (
                <div className="mt-0.5 pl-4 text-[11px] font-bold">&gt;&gt; {item.item_notes}</div>
              )}
            </div>
          ))}
        </div>

        <div className="space-y-0.5 border-t-2 border-black pt-1.5 text-xs font-bold">
          <div className="flex justify-between">
            <span>{isAddOn ? 'This slip items:' : 'Items total:'}</span>
            <span>{rs(itemsTotal)}</span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between">
              <span>Discount on order:</span>
              <span>- {rs(discount)}</span>
            </div>
          )}
          {orderTotal > 0 && (
            <div className="flex justify-between text-sm font-black">
              <span>Order total:</span>
              <span>{rs(orderTotal)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span>Payment:</span>
            <span>{isPaid ? 'PAID' : 'UNPAID'}</span>
          </div>
        </div>

        <div className="mt-3 space-y-2 text-[10px] font-bold">
          <div>Cashier: ______________________</div>
          <div>Kitchen checked: ______________</div>
        </div>

        <div className="mt-2 text-center text-[10px] font-bold">
          Punched by: {order.punched_by || 'Counter'} • Match with kitchen copy
        </div>
      </div>
    </div>
  );
}

export default function PrintKotPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-600">Preparing Kitchen KOT...</div>}>
      <PrintKotContent />
    </Suspense>
  );
}