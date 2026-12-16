// FILE: app/print/dine-in/[orderId]/page.tsx
// Dine-in bill. Prints a SINGLE Customer Copy slip per print job.
// Every print after the first is marked "REPRINT #n".
// Replace your existing src/app/print/dine-in/[orderId]/page.tsx with this file.

'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useParams } from 'next/navigation';
import { Printer, Save, Calculator } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { offlineDb } from '@/lib/offlineDb';
import { ReceiptHeader, ReceiptFooter } from '@/components/print/ReceiptBrand';

interface PrintableDineInOrder {
  id: string;
  receipt_number: string;
  table_label: string | null;
  subtotal: number;
  discount_amount: number;
  service_charge: number;
  delivery_fee?: number | null;
  tax_amount: number;
  total_amount: number;
  payment_status: string;
  payment_method: string | null;
  punched_by: string | null;
  opened_at: string;
  bill_print_count?: number | null;
  order_items: {
    id: string;
    item_name: string;
    variant_name: string | null;
    quantity: number;
    unit_price: number;
    line_total: number;
    item_notes: string | null;
  }[];
}

const ORDER_FIELDS = `
  id,
  receipt_number,
  table_label,
  subtotal,
  discount_amount,
  service_charge,
  tax_amount,
  total_amount,
  payment_status,
  payment_method,
  punched_by,
  opened_at,
  order_items (
    id,
    item_name,
    variant_name,
    quantity,
    unit_price,
    line_total,
    item_notes
  )
`;

const ORDER_FIELDS_WITH_DELIVERY = ORDER_FIELDS.replace(
  'service_charge,',
  'service_charge,\n  delivery_fee,'
);

// Same query plus the print counter (needs the bill_print_count column)
const ORDER_FIELDS_WITH_COUNT = ORDER_FIELDS_WITH_DELIVERY.replace(
  'opened_at,',
  'opened_at,\n  bill_print_count,'
);

const rs = (n: number) => `Rs.${Math.round(Number(n || 0)).toLocaleString()}`;

const localCountKey = (id: string) => `bill_prints:${id}`;

function readLocalCount(id: string): number {
  try {
    return Number(window.localStorage.getItem(localCountKey(id)) || 0) || 0;
  } catch {
    return 0;
  }
}

function writeLocalCount(id: string, n: number) {
  try {
    window.localStorage.setItem(localCountKey(id), String(n));
  } catch {
    /* storage unavailable: ignore */
  }
}

function computeNetTotal(
  subtotal: number,
  discount: number,
  serviceCharge: number,
  deliveryFee: number,
  tax: number
): number {
  const raw =
    Number(subtotal || 0) -
    Number(discount || 0) +
    Number(serviceCharge || 0) +
    Number(deliveryFee || 0) +
    Number(tax || 0);
  return Math.max(0, Math.round(raw));
}

function PrintDineInContent() {
  const params = useParams<{ orderId: string }>();
  const orderId = params?.orderId;
  const [order, setOrder] = useState<PrintableDineInOrder | null>(null);
  const [formattedDate, setFormattedDate] = useState<string>('');
  const [printedAt, setPrintedAt] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [printsBefore, setPrintsBefore] = useState(0);
  const [sessionPrints, setSessionPrints] = useState(0);
  const [isLocalOrder, setIsLocalOrder] = useState(false);

  // Editable charge fields (shown only in screen preview, never printed)
  const [discountInput, setDiscountInput] = useState<string>('0');
  const [serviceChargeInput, setServiceChargeInput] = useState<string>('0');
  const [deliveryFeeInput, setDeliveryFeeInput] = useState<string>('0');
  const [totalInput, setTotalInput] = useState<string>('0');
  const [savingCharges, setSavingCharges] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const syncEditorFromOrder = (row: PrintableDineInOrder) => {
    const disc = Number(row.discount_amount || 0);
    const svc = Number(row.service_charge || 0);
    const del = Number(row.delivery_fee || 0);
    const tot = Number(row.total_amount || 0);
    setDiscountInput(String(disc));
    setServiceChargeInput(String(svc));
    setDeliveryFeeInput(String(del));
    setTotalInput(String(tot));
  };

  useEffect(() => {
    if (!orderId) return;
    (async () => {
      let typed: PrintableDineInOrder | null = null;
      const localRecord = await offlineDb.local_orders.get(orderId);

      if (localRecord) {
        setIsLocalOrder(true);
        typed = {
          id: localRecord.id,
          receipt_number: localRecord.receipt_number,
          table_label: localRecord.table_label,
          subtotal: localRecord.subtotal,
          discount_amount: localRecord.discount_amount,
          service_charge: localRecord.service_charge,
          delivery_fee: (localRecord as { delivery_fee?: number | null }).delivery_fee ?? 0,
          tax_amount: localRecord.tax_amount,
          total_amount: localRecord.total_amount,
          payment_status: localRecord.payment_status,
          payment_method: localRecord.payment_method,
          punched_by: localRecord.punched_by,
          opened_at: localRecord.opened_at,
          order_items: (localRecord.items || []).map((it) => ({
            id: it.id,
            item_name: it.item_name,
            variant_name: it.variant_name,
            quantity: it.quantity,
            unit_price: it.unit_price,
            line_total: it.line_total,
            item_notes: it.item_notes,
          })),
        };
      } else if (typeof navigator === 'undefined' || navigator.onLine) {
        const withCountAndDelivery = await supabase
          .from('orders')
          .select(ORDER_FIELDS_WITH_COUNT)
          .eq('id', orderId)
          .single();

        let rowData: unknown = withCountAndDelivery.data;
        if (withCountAndDelivery.error) {
          const withCountOnly = await supabase
            .from('orders')
            .select(ORDER_FIELDS_WITH_COUNT.replace('\n  delivery_fee,', ''))
            .eq('id', orderId)
            .single();

          if (!withCountOnly.error && withCountOnly.data) {
            rowData = withCountOnly.data;
          } else {
            const plain = await supabase
              .from('orders')
              .select(ORDER_FIELDS)
              .eq('id', orderId)
              .single();
            rowData = plain.data;
          }
        }

        if (rowData) {
          typed = rowData as PrintableDineInOrder;
        }
      }

      if (typed) {
        setOrder(typed);
        syncEditorFromOrder(typed);
        setPrintsBefore(Math.max(Number(typed.bill_print_count ?? 0), readLocalCount(typed.id)));
        setFormattedDate(
          new Date(typed.opened_at).toLocaleString('en-PK', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })
        );
      }
      setPrintedAt(
        new Date().toLocaleString('en-PK', {
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      );
      setLoading(false);
    })();
  }, [orderId]);

  if (loading) {
    return <div className="p-6 text-xs text-slate-600">Loading dine-in bill...</div>;
  }

  if (!order) {
    return <div className="p-6 text-xs text-rose-600">Dine-in receipt not found.</div>;
  }

  const printNo = printsBefore + sessionPrints;
  const copyTag = printNo === 0 ? 'ORIGINAL' : `REPRINT #${printNo}`;
  const discount = Number(order.discount_amount || 0);
  const serviceCharge = Number(order.service_charge || 0);
  const deliveryFee = Number(order.delivery_fee || 0);

  const handleRecalculateTotal = () => {
    const disc = Math.max(0, Number(discountInput || 0));
    const svc = Math.max(0, Number(serviceChargeInput || 0));
    const del = Math.max(0, Number(deliveryFeeInput || 0));
    const calc = computeNetTotal(order.subtotal, disc, svc, del, order.tax_amount);
    setTotalInput(String(calc));
    setSaveMessage(null);
  };

  const handleSaveCharges = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCharges(true);
    setSaveMessage(null);

    const disc = Math.max(0, Number(discountInput || 0));
    const svc = Math.max(0, Number(serviceChargeInput || 0));
    const del = Math.max(0, Number(deliveryFeeInput || 0));
    const nextTotal =
      totalInput.trim() !== '' && !Number.isNaN(Number(totalInput))
        ? Math.max(0, Math.round(Number(totalInput)))
        : computeNetTotal(order.subtotal, disc, svc, del, order.tax_amount);

    const payload: Record<string, number> = {
      discount_amount: disc,
      service_charge: svc,
      delivery_fee: del,
      total_amount: nextTotal,
    };

    try {
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (isOnline && !isLocalOrder) {
        const updateRes = await supabase.from('orders').update(payload).eq('id', order.id);
        if (updateRes.error) {
          // Retry without delivery_fee if column is not added in Supabase yet
          await supabase
            .from('orders')
            .update({
              discount_amount: disc,
              service_charge: svc,
              total_amount: nextTotal,
            })
            .eq('id', order.id);
        }
      }

      const existingLocal = await offlineDb.local_orders.get(order.id);
      if (existingLocal) {
        await offlineDb.local_orders.update(order.id, {
          discount_amount: disc,
          service_charge: svc,
          total_amount: nextTotal,
          ...( { delivery_fee: del } as Record<string, number> ),
        });
      }

      const updatedOrder: PrintableDineInOrder = {
        ...order,
        discount_amount: disc,
        service_charge: svc,
        delivery_fee: del,
        total_amount: nextTotal,
      };
      setOrder(updatedOrder);
      syncEditorFromOrder(updatedOrder);
      setSaveMessage('Bill updated for printing.');
    } catch {
      setSaveMessage('Could not save changes. Please try again.');
    } finally {
      setSavingCharges(false);
    }
  };

  const handlePrint = async () => {
    const next = printNo + 1;
    writeLocalCount(order.id, next);

    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
    if (isOnline && !isLocalOrder) {
      // Silently ignored if the bill_print_count column is not added yet
      await supabase.from('orders').update({ bill_print_count: next }).eq('id', order.id);
    }

    window.print();
    setSessionPrints((n) => n + 1);
  };

  return (
    <div className="min-h-screen bg-slate-200 p-4 print:min-h-0 print:bg-white print:p-0">
      <div className="mx-auto mb-4 w-[80mm] space-y-2.5 print:hidden">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => window.close()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print bill</span>
          </button>
        </div>

        {/* Editable Charges Panel (never shown on printed slip) */}
        <form
          onSubmit={handleSaveCharges}
          className="space-y-2 rounded-lg border border-slate-300 bg-white p-2.5 text-xs shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
            <span className="font-bold text-slate-800">Edit Charges Before Print</span>
            <span className="text-[11px] text-slate-500">Sub: {rs(order.subtotal)}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-0.5 block text-[11px] font-semibold text-slate-600">
                Service Charge
              </span>
              <input
                type="number"
                min="0"
                step="1"
                value={serviceChargeInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setServiceChargeInput(val);
                  setTotalInput(
                    String(
                      computeNetTotal(
                        order.subtotal,
                        Number(discountInput || 0),
                        Number(val || 0),
                        Number(deliveryFeeInput || 0),
                        order.tax_amount
                      )
                    )
                  );
                }}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs text-slate-900"
              />
            </label>

            <label className="block">
              <span className="mb-0.5 block text-[11px] font-semibold text-slate-600">
                Discount
              </span>
              <input
                type="number"
                min="0"
                step="1"
                value={discountInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setDiscountInput(val);
                  setTotalInput(
                    String(
                      computeNetTotal(
                        order.subtotal,
                        Number(val || 0),
                        Number(serviceChargeInput || 0),
                        Number(deliveryFeeInput || 0),
                        order.tax_amount
                      )
                    )
                  );
                }}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs text-slate-900"
              />
            </label>

            <label className="block">
              <span className="mb-0.5 block text-[11px] font-semibold text-slate-600">
                Delivery Fee
              </span>
              <input
                type="number"
                min="0"
                step="1"
                value={deliveryFeeInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setDeliveryFeeInput(val);
                  setTotalInput(
                    String(
                      computeNetTotal(
                        order.subtotal,
                        Number(discountInput || 0),
                        Number(serviceChargeInput || 0),
                        Number(val || 0),
                        order.tax_amount
                      )
                    )
                  );
                }}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs text-slate-900"
              />
            </label>

            <label className="block">
              <span className="mb-0.5 block text-[11px] font-semibold text-slate-600">
                Net Bill Total
              </span>
              <input
                type="number"
                min="0"
                step="1"
                value={totalInput}
                onChange={(e) => setTotalInput(e.target.value)}
                className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-bold text-slate-900"
              />
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleRecalculateTotal}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Calculator className="h-3 w-3" />
              <span>Auto Total</span>
            </button>

            <button
              type="submit"
              disabled={savingCharges}
              className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Save className="h-3 w-3" />
              <span>{savingCharges ? 'Saving...' : 'Save Charges'}</span>
            </button>
          </div>

          {saveMessage && (
            <div className="rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800">
              {saveMessage}
            </div>
          )}
        </form>

        {printNo > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
            This bill was already printed {printNo} time{printNo === 1 ? '' : 's'}. The next print
            will be marked REPRINT #{printNo}.
          </div>
        )}
      </div>

      {/* ---------------- SINGLE CUSTOMER RECEIPT SLIP ---------------- */}
      <div className="mx-auto w-[80mm] bg-white p-3 font-mono text-[11px] leading-snug text-black shadow print:shadow-none">
        <div className="mb-1.5 flex items-center justify-between border-b border-black pb-1 text-[10px] font-extrabold uppercase">
          <span>Customer copy</span>
          <span>{copyTag}</span>
        </div>

        {printNo > 0 && (
          <div className="mb-1.5 border-2 border-black py-0.5 text-center text-xs font-black tracking-widest">
            *** REPRINT ***
          </div>
        )}

        <div className="mb-2 border-2 border-black bg-black py-1 text-center text-xs font-extrabold tracking-wider text-white print:bg-white print:text-black">
          *** DINE-IN TABLE ***
        </div>

        <ReceiptHeader receiptNumber={order.receipt_number} dateText={formattedDate} />

        <div className="space-y-0.5 border-b border-dashed border-black py-2">
          <div>
            <strong>Table:</strong> {order.table_label || 'Dine-In'}
          </div>
          {order.punched_by && (
            <div>
              <strong>Server:</strong> {order.punched_by}
            </div>
          )}
        </div>

        <div className="space-y-1.5 border-b border-dashed border-black py-2">
          <div className="flex justify-between border-b border-black pb-1 text-[10px] font-bold">
            <span>ITEM</span>
            <span>AMOUNT</span>
          </div>

          {order.order_items?.map((item) => (
            <div key={item.id}>
              <div className="flex justify-between gap-2">
                <span className="font-bold">
                  {item.quantity}x {item.item_name}
                  {item.variant_name ? ` (${item.variant_name})` : ''}
                </span>
                <span className="shrink-0 font-bold">{rs(item.line_total)}</span>
              </div>
              {item.item_notes && <div className="pl-3 text-[10px]">* {item.item_notes}</div>}
            </div>
          ))}
        </div>

        <div className="space-y-1 pt-2">
          <div className="flex justify-between gap-2">
            <span>Subtotal</span>
            <span className="shrink-0">{rs(order.subtotal)}</span>
          </div>

          {serviceCharge > 0 && (
            <div className="flex justify-between gap-2">
              <span>Service Charge</span>
              <span className="shrink-0">{rs(serviceCharge)}</span>
            </div>
          )}

          {discount > 0 && (
            <div className="flex justify-between gap-2">
              <span>Discount</span>
              <span className="shrink-0">-{rs(discount)}</span>
            </div>
          )}

          {deliveryFee > 0 && (
            <div className="flex justify-between gap-2">
              <span>Delivery Fee</span>
              <span className="shrink-0">{rs(deliveryFee)}</span>
            </div>
          )}

          {Number(order.tax_amount) > 0 && (
            <div className="flex justify-between gap-2">
              <span>Tax</span>
              <span className="shrink-0">{rs(order.tax_amount)}</span>
            </div>
          )}

          <div className="flex justify-between gap-2 border-t-2 border-black pt-1 text-xs font-extrabold">
            <span>NET BILL</span>
            <span className="shrink-0">{rs(order.total_amount)}</span>
          </div>

          <div className="pt-1 text-[10px]">
            Status: <strong>{order.payment_status.toUpperCase()}</strong>
            {order.payment_method ? ` (${order.payment_method.replace('_', ' ')})` : ''}
          </div>
        </div>

        {discount > 0 && (
          <div className="mt-2 border-2 border-black px-1.5 py-1 text-center text-[10px] font-black">
            DISCOUNT GIVEN: {rs(discount)}
          </div>
        )}

        <div className="mt-3 space-y-0.5 border-t border-dashed border-black pt-2 text-center text-[10px]">
          <ReceiptFooter message="Thank you for dining with us!" />
          <div>Printed {printedAt}</div>
        </div>
      </div>
    </div>
  );
}

export default function PrintDineInReceiptPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-600">Loading dine-in bill...</div>}>
      <PrintDineInContent />
    </Suspense>
  );
}