// FILE: app/print/kot/[orderId]/page.tsx
// Kitchen order ticket. Prints a SINGLE Kitchen Copy slip per print job.
// Sized for 58mm thermal paper: the inline @page below is authoritative.
// Replace your existing src/app/print/kot/[orderId]/page.tsx with this file.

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
  waiter_name?: string | null;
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

const ORDER_FIELDS_WITH_WAITER = ORDER_FIELDS_WITH_PHONE.replace(
  'table_label,',
  'table_label,\n  waiter_name,'
);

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
        waiter_name: localRecord.waiter_name ?? null,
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
      // Try with customer_phone + waiter_name; fall back progressively if columns don't exist yet
      const withWaiter = await supabase
        .from('orders')
        .select(ORDER_FIELDS_WITH_WAITER)
        .eq('id', orderId)
        .single();

      let rowData: unknown = withWaiter.data;
      if (withWaiter.error) {
        const withPhone = await supabase
          .from('orders')
          .select(ORDER_FIELDS_WITH_PHONE)
          .eq('id', orderId)
          .single();
        rowData = withPhone.data;

        if (withPhone.error) {
          const withoutPhone = await supabase
            .from('orders')
            .select(ORDER_FIELDS)
            .eq('id', orderId)
            .single();
          rowData = withoutPhone.data;
        }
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

  const waiterLabel = order.waiter_name?.trim() || null;

  const reprintStrip = reprintAll ? (
    <div className="mb-1.5 border-2 border-black py-0.5 text-center text-[10px] font-black tracking-widest">
      *** REPRINT ***
    </div>
  ) : null;

  return (
    <>
      {/* 58mm thermal paper — authoritative page size for this route */}
      <style>{`
        @media print {
          @page { size: 58mm auto; margin: 0mm; }
          html, body { width: 58mm; margin: 0; padding: 0; background: #fff; }
        }
      `}</style>

      <div className="min-h-screen bg-slate-200 p-4 print:min-h-0 print:bg-white print:p-0">
        {/* Screen-only controls (never printed) */}
        <div className="mx-auto mb-4 w-full max-w-[420px] space-y-2 print:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => window.close()}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>

              <a
                href={`/print/kot/${order.id}?reprint=1`}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reprint all</span>
              </a>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print KOT</span>
            </button>
          </div>

          {reprintAll && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
              Reprint mode active: showing all active items on this KOT.
            </div>
          )}
        </div>

        {/* ---------------- SINGLE KITCHEN SLIP (58mm) ---------------- */}
        <div className="mx-auto w-[58mm] max-w-full overflow-hidden bg-white p-[2mm] font-mono text-black shadow print:w-[58mm] print:px-[1mm] print:py-[1.5mm] print:shadow-none">
          <div className="mb-1.5 flex items-center justify-between gap-1 border-b border-black pb-1 text-[9px] font-extrabold uppercase">
            <span className="truncate">Kitchen copy</span>
            <span className="shrink-0">Single slip</span>
          </div>

          {reprintStrip}

          <div className="break-words border-2 border-black bg-black px-1 py-1 text-center text-[11px] font-extrabold uppercase leading-tight tracking-tight text-white print:bg-white print:text-black">
            {headerBanner}
          </div>

          <div className="mt-2 border-b-2 border-black pb-2 text-center">
            <div className="break-words text-[15px] font-black leading-tight tracking-tight">
              {titleLine}
            </div>
            {isDineIn && waiterLabel && (
              <div className="break-words text-[11px] font-extrabold">
                Waiter: {waiterLabel}
              </div>
            )}
            <div className="break-words text-[10px] font-bold">
              {order.receipt_number} {printedAt ? `• ${printedAt}` : ''}
            </div>
            {order.external_order_id && (
              <div className="break-words text-[10px] font-bold">
                Ref: #{order.external_order_id}
              </div>
            )}
            {!isDineIn && order.customer_phone && (
              <div className="break-words text-[10px] font-bold">Tel: {order.customer_phone}</div>
            )}
          </div>

          {order.notes && (
            <div className="break-words border-b border-dashed border-black py-1.5 text-[10px] font-bold leading-tight">
              ORDER NOTE: {order.notes}
            </div>
          )}

          <div className="space-y-2 py-2">
            {itemsToPrint.map((item) => (
              <div key={item.id} className="border-b border-dashed border-black pb-1.5">
                <div className="flex items-start gap-1.5 text-[12px] font-black leading-tight">
                  <span className="shrink-0 rounded border-2 border-black px-1 py-0.5 text-[13px] leading-none">
                    {item.quantity}x
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="break-words">
                      {item.item_name}
                      {item.variant_name ? ` (${item.variant_name})` : ''}
                    </div>
                    <div className="break-words text-[9px] font-bold uppercase">
                      [{item.kitchen_station}]
                    </div>
                  </div>
                </div>

                {item.item_notes && (
                  <div className="mt-1 break-words pl-7 text-[11px] font-extrabold leading-tight">
                    &gt;&gt; {item.item_notes}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="break-words pt-1 text-center text-[9px] font-bold leading-tight">
            Punched by: {order.punched_by || 'Counter'} • KHAASDAAN KITCHEN
          </div>
          <div className="mt-1 text-center text-[9px] font-bold leading-tight">
            {itemsToPrint.reduce((s, i) => s + i.quantity, 0)} item(s) on this slip
          </div>
        </div>
      </div>
    </>
  );
}

export default function PrintKotPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-600">Preparing Kitchen KOT...</div>}>
      <PrintKotContent />
    </Suspense>
  );
}