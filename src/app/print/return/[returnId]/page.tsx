'use client';

import { Suspense, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';

type ReturnSlip = {
  return_number: string;
  original_receipt_number: string | null;
  refund_method: string;
  subtotal: number;
  total_refund: number;
  reason: string | null;
  processed_by: string | null;
  created_at: string;
  sale_return_items: {
    id: string;
    item_name: string;
    variant_name: string | null;
    quantity: number;
    line_total: number;
  }[];
};

function ReturnSlipContent() {
  const { returnId } = useParams<{ returnId: string }>();
  const [slip, setSlip] = useState<ReturnSlip | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!returnId) return;

    let active = true;
    async function load() {
      const { data: head, error: headError } = await supabase
        .from('sale_returns')
        .select('*')
        .eq('id', returnId)
        .single();
      if (!active) return;
      if (headError) return setError(headError.message);

      const { data: lines, error: lineError } = await supabase
        .from('sale_return_items')
        .select('*')
        .eq('return_id', returnId);
      if (!active) return;
      if (lineError) return setError(lineError.message);

      setSlip({ ...head, sale_return_items: lines ?? [] } as ReturnSlip);
    }

    load();
    return () => {
      active = false;
    };
  }, [returnId]);

  if (error) return <p className="p-4 text-red-700">{error}</p>;
  if (!slip) return <p className="p-4">Loading...</p>;

  const adjustment = Number(slip.total_refund) - Number(slip.subtotal);

  return (
    <main className="min-h-screen bg-white p-4 text-black">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #slip, #slip * { visibility: visible; }
          #slip { position: absolute; left: 0; top: 0; }
          @page { size: 80mm auto; margin: 0; }
        }
      `}</style>

      <div id="slip" className="mx-auto w-[72mm] space-y-2 p-1 font-mono text-xs">
        <h1 className="text-center text-base font-bold">KHAASDAAN</h1>
        <p className="text-center font-bold">SALE RETURN</p>
        <div>
          <p>Return: {slip.return_number}</p>
          <p>Bill: {slip.original_receipt_number}</p>
          <p>Date: {new Date(slip.created_at).toLocaleString('en-PK')}</p>
          <p>Staff: {slip.processed_by}</p>
        </div>
        <table className="w-full border-y border-dashed border-black">
          <tbody>
            {slip.sale_return_items.map((i) => (
              <tr key={i.id} className="align-top">
                <td>{i.quantity} x {i.item_name} {i.variant_name}</td>
                <td className="text-right">{Number(i.line_total).toFixed(0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="flex justify-between"><span>Items</span><span>{Number(slip.subtotal).toFixed(0)}</span></p>
        {Math.abs(adjustment) >= 1 && (
          <p className="flex justify-between"><span>Discount/Tax</span><span>{adjustment.toFixed(0)}</span></p>
        )}
        <p className="flex justify-between text-sm font-bold"><span>REFUND</span><span>Rs {Number(slip.total_refund).toFixed(0)}</span></p>
        <p>Method: {slip.refund_method}</p>
        <p>Reason: {slip.reason}</p>
        <p className="pt-6">Customer signature: ________</p>
      </div>

      <div className="mt-4 flex justify-center gap-3 print:hidden">
        <button className="rounded bg-black px-4 py-2 text-white" onClick={() => window.print()}>Print</button>
        <a className="rounded border px-4 py-2" href="/pos/returns">New Return</a>
      </div>
    </main>
  );
}

export default function ReturnSlipPage() {
  return (
    <Suspense fallback={<p className="p-4">Loading...</p>}>
      <ReturnSlipContent />
    </Suspense>
  );
}