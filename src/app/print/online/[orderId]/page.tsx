// FILE: app/print/online/[orderId]/page.tsx
// Online / takeaway / walk-in bill. Prints a SINGLE Customer Copy slip per print job.
// Every print after the first is marked "REPRINT #n".
// Replace your existing src/app/print/online/[orderId]/page.tsx with this file.

'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useParams } from 'next/navigation';
import { Printer, Save, Calculator } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { ReceiptHeader, ReceiptFooter } from '@/components/print/ReceiptBrand';

interface PrintableOnlineOrder {
  id: string;
  receipt_number: string;
  channel: string;
  order_type: 'delivery' | 'takeaway' | string;
  external_order_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  delivery_area: string | null;
  delivery_address: string | null;
  notes: string | null;
  subtotal: number;
  discount_amount: number;
  service_charge?: number | null;
  delivery_fee: number;
  tax_amount: number;
  total_amount: number;
  payment_status: string;
  payment_method: string | null;
  created_at: string;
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
  channel,
  order_type,
  external_order_id,
  customer_name,
  customer_phone,
  delivery_area,
  delivery_address,
  notes,
  subtotal,
  discount_amount,
  service_charge,
  delivery_fee,
  tax_amount,
  total_amount,
  payment_status,
  payment_method,
  created_at,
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

const ORDER_FIELDS_WITHOUT_SERVICE_CHARGE = ORDER_FIELDS.replace('\n  service_charge,', '');

// Same query plus the print counter (needs the bill_print_count column)
const ORDER_FIELDS_WITH_COUNT = ORDER_FIELDS.replace(
  'created_at,',
  'created_at,\n  bill_print_count,'
);

const ORDER_FIELDS_WITH_COUNT_NO_SERVICE = ORDER_FIELDS_WITHOUT_SERVICE_CHARGE.replace(
  'created_at,',
  'created_at,\n  bill_print_count,'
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

function PrintOnlineContent() {
  const params = useParams<{ orderId: string }>();
  const orderId = params?.orderId;
  const [order, setOrder] = useState<PrintableOnlineOrder | null>(null);
  const [formattedDate, setFormattedDate] = useState<string>('');
  const [printedAt, setPrintedAt] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [printsBefore, setPrintsBefore] = useState(0);
  const [sessionPrints, setSessionPrints] = useState(0);

  // Editable charge fields (shown only in screen preview, never printed)
  const [serviceChargeInput, setServiceChargeInput] = useState<string>('0');
  const [discountInput, setDiscountInput] = useState<string>('0');
  const [deliveryFeeInput, setDeliveryFeeInput] = useState<string>('0');
  const [totalInput, setTotalInput] = useState<string>('0');
  const [savingCharges, setSavingCharges] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const syncEditorFromOrder = (row: PrintableOnlineOrder) => {
    setServiceChargeInput(String(Number(row.service_charge || 0)));
    setDiscountInput(String(Number(row.discount_amount || 0)));
    setDeliveryFeeInput(String(Number(row.delivery_fee || 0)));
    setTotalInput(String(Number(row.total_amount || 0)));
  };

  useEffect(() => {
    if (!orderId) return;
    (async () => {
      const withCount = await supabase
        .from('orders')
        .select(ORDER_FIELDS_WITH_COUNT)
        .eq('id', orderId)
        .single();

      let rowData: unknown = withCount.data;
      if (withCount.error) {
        const withCountNoSvc = await supabase
          .from('orders')
          .select(ORDER_FIELDS_WITH_COUNT_NO_SERVICE)
          .eq('id', orderId)
          .single();

        if (!withCountNoSvc.error && withCountNoSvc.data) {
          rowData = withCountNoSvc.data;
        } else {
          const plain = await supabase
            .from('orders')
            .select(ORDER_FIELDS)
            .eq('id', orderId)
            .single();

          if (!plain.error && plain.data) {
            rowData = plain.data;
          } else {
            const plainNoSvc = await supabase
              .from('orders')
              .select(ORDER_FIELDS_WITHOUT_SERVICE_CHARGE)
              .eq('id', orderId)
              .single();
            rowData = plainNoSvc.data;
          }
        }
      }

      if (rowData) {
        const typed = rowData as PrintableOnlineOrder;
        setOrder(typed);
        syncEditorFromOrder(typed);
        setPrintsBefore(Math.max(Number(typed.bill_print_count ?? 0), readLocalCount(typed.id)));
        setFormattedDate(
          new Date(typed.created_at).toLocaleString('en-PK', {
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
    return <div className="p-6 text-xs text-slate-600">Loading receipt...</div>;
  }

  if (!order) {
    return <div className="p-6 text-xs text-rose-600">Receipt not found.</div>;
  }

  const isTakeaway = order.order_type === 'takeaway';
  const topBannerLabel = isTakeaway ? 'TAKEAWAY / COLLECTION' : 'ONLINE ORDER';
  const printNo = printsBefore + sessionPrints;
  const copyTag = printNo === 0 ? 'ORIGINAL' : `REPRINT #${printNo}`;
  const discount = Number(order.discount_amount || 0);
  const serviceCharge = Number(order.service_charge || 0);
  const deliveryFee = Number(order.delivery_fee || 0);

  const handleRecalculateTotal = () => {
    const svc = Math.max(0, Number(serviceChargeInput || 0));
    const disc = Math.max(0, Number(discountInput || 0));
    const del = Math.max(0, Number(deliveryFeeInput || 0));
    const calc = computeNetTotal(order.subtotal, disc, svc, del, order.tax_amount);
    setTotalInput(String(calc));
    setSaveMessage(null);
  };

  const handleSaveCharges = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCharges(true);
    setSaveMessage(null);

    const svc = Math.max(0, Number(serviceChargeInput || 0));
    const disc = Math.max(0, Number(discountInput || 0));
    const del = Math.max(0, Number(deliveryFeeInput || 0));
    const nextTotal =
      totalInput.trim() !== '' && !Number.isNaN(Number(totalInput))
        ? Math.max(0, Math.round(Number(totalInput)))
        : computeNetTotal(order.subtotal, disc, svc, del, order.tax_amount);

    try {
      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (isOnline) {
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
              discount_amount: disc,
              delivery_fee: del,
              total_amount: nextTotal,
            })
            .eq('id', order.id);
        }
      }

      const updated: PrintableOnlineOrder = {
        ...order,
        service_charge: svc,
        discount_amount: disc,
        delivery_fee: del,
        total_amount: nextTotal,
      };
      setOrder(updated);
      syncEditorFromOrder(updated);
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
    if (isOnline) {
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
                Total Amount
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
          *** {topBannerLabel} ***
        </div>

        <ReceiptHeader receiptNumber={order.receipt_number} dateText={formattedDate} />

        <div className="space-y-0.5 border-b border-dashed border-black py-2">
          <div>
            <strong>Source:</strong> {order.channel.replace('_', ' ').toUpperCase()}
          </div>
          <div>
            <strong>Mode:</strong> {isTakeaway ? 'Takeaway / Collection' : 'Home Delivery'}
          </div>
          {order.external_order_id && (
            <div>
              <strong>Platform Ref:</strong> {order.external_order_id}
            </div>
          )}
          {order.customer_name && (
            <div>
              <strong>Customer:</strong> {order.customer_name}
            </div>
          )}
          {order.customer_phone && (
            <div>
              <strong>Phone:</strong> {order.customer_phone}
            </div>
          )}
          {!isTakeaway && order.delivery_area && (
            <div>
              <strong>Area:</strong> {order.delivery_area}
            </div>
          )}
          {!isTakeaway && order.delivery_address && (
            <div>
              <strong>Address:</strong> {order.delivery_address}
            </div>
          )}
          {order.notes && (
            <div>
              <strong>Note:</strong> {order.notes}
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

          {!isTakeaway && deliveryFee > 0 && (
            <div className="flex justify-between gap-2">
              <span>Delivery Fee</span>
              <span className="shrink-0">{rs(deliveryFee)}</span>
            </div>
          )}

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

          {Number(order.tax_amount) > 0 && (
            <div className="flex justify-between gap-2">
              <span>Tax</span>
              <span className="shrink-0">{rs(order.tax_amount)}</span>
            </div>
          )}

          <div className="flex justify-between gap-2 border-t-2 border-black pt-1 text-xs font-extrabold">
            <span>TOTAL</span>
            <span className="shrink-0">{rs(order.total_amount)}</span>
          </div>

          <div className="pt-1 text-[10px]">
            Payment: <strong>{order.payment_status.toUpperCase()}</strong>
            {order.payment_method ? ` (${order.payment_method.replace('_', ' ')})` : ''}
          </div>
        </div>

        {discount > 0 && (
          <div className="mt-2 border-2 border-black px-1.5 py-1 text-center text-[10px] font-black">
            DISCOUNT GIVEN: {rs(discount)}
          </div>
        )}

        <div className="mt-3 space-y-0.5 border-t border-dashed border-black pt-2 text-center text-[10px]">
          <ReceiptFooter message="Thank you for ordering with us!" />
          <div>Printed {printedAt}</div>
        </div>
      </div>
    </div>
  );
}

export default function PrintOnlineReceiptPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-600">Loading receipt...</div>}>
      <PrintOnlineContent />
    </Suspense>
  );
}