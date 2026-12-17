'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Ingredient = {
  id: string;
  name: string;
  unit: string;
  current_stock: number;
  reorder_level: number;
  avg_cost: number;
};

type Movement = {
  id: string;
  ingredient_id: string;
  type: 'purchase' | 'sale' | 'wastage' | 'adjustment';
  qty: number;
  unit_cost: number | null;
  note: string | null;
  created_at: string;
};

type Action = 'purchase' | 'wastage' | 'count';

const UNITS = ['kg', 'g', 'litre', 'ml', 'piece', 'dozen', 'packet'];
const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;
const num = (v: unknown) => Number(v ?? 0);

export default function InventoryPage() {
  const [items, setItems] = useState<Ingredient[]>([]);
  const [moves, setMoves] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');

  // new ingredient form
  const [newName, setNewName] = useState('');
  const [newUnit, setNewUnit] = useState('kg');
  const [newReorder, setNewReorder] = useState('');

  // stock action form
  const [action, setAction] = useState<Action>('purchase');
  const [ingredientId, setIngredientId] = useState('');
  const [qty, setQty] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const [ing, mov] = await Promise.all([
      supabase.from('ingredients').select('*').order('name'),
      supabase
        .from('stock_movements')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(40),
    ]);
    if (ing.error) setError(ing.error.message);
    else
      setItems(
        (ing.data ?? []).map((i) => ({
          ...i,
          current_stock: num(i.current_stock),
          reorder_level: num(i.reorder_level),
          avg_cost: num(i.avg_cost),
        }))
      );
    if (mov.error) setError(mov.error.message);
    else setMoves((mov.data ?? []).map((m) => ({ ...m, qty: num(m.qty) })));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const nameOf = (id: string) => items.find((i) => i.id === id)?.name ?? '—';
  const unitOf = (id: string) => items.find((i) => i.id === id)?.unit ?? '';

  const stockValue = useMemo(
    () => items.reduce((s, i) => s + Math.max(i.current_stock, 0) * i.avg_cost, 0),
    [items]
  );
  const lowCount = items.filter((i) => i.current_stock <= i.reorder_level).length;
  const filtered = items.filter((i) => i.name.toLowerCase().includes(search.toLowerCase()));
  const selected = items.find((i) => i.id === ingredientId);

  async function addIngredient(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setError('');
    const { error } = await supabase.from('ingredients').insert({
      name: newName.trim(),
      unit: newUnit,
      reorder_level: Number(newReorder) || 0,
    });
    setBusy(false);
    if (error) {
      setError(error.message.includes('duplicate') ? 'That ingredient already exists.' : error.message);
      return;
    }
    setNewName('');
    setNewReorder('');
    load();
  }

  async function submitAction(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) {
      setError('Choose an ingredient.');
      return;
    }
    const q = Number(qty);
    if (isNaN(q) || qty === '' || (action !== 'count' && q <= 0)) {
      setError(action === 'count' ? 'Enter the counted quantity.' : 'Enter a quantity above zero.');
      return;
    }

    let delta = 0;
    let newStock = selected.current_stock;
    let newAvg = selected.avg_cost;
    let moveType: Movement['type'] = 'purchase';
    let cost: number | null = null;

    if (action === 'purchase') {
      const c = Number(unitCost);
      if (!c || c <= 0) {
        setError('Enter the cost per unit.');
        return;
      }
      delta = q;
      cost = c;
      const base = Math.max(selected.current_stock, 0);
      newStock = selected.current_stock + q;
      newAvg = (base * selected.avg_cost + q * c) / (base + q);
      moveType = 'purchase';
    } else if (action === 'wastage') {
      delta = -q;
      newStock = selected.current_stock - q;
      cost = selected.avg_cost;
      moveType = 'wastage';
    } else {
      delta = q - selected.current_stock;
      newStock = q;
      cost = selected.avg_cost;
      moveType = 'adjustment';
    }

    setBusy(true);
    setError('');
    const mv = await supabase.from('stock_movements').insert({
      ingredient_id: selected.id,
      type: moveType,
      qty: delta,
      unit_cost: cost,
      note: note.trim() || null,
    });
    if (mv.error) {
      setBusy(false);
      setError(mv.error.message);
      return;
    }
    const up = await supabase
      .from('ingredients')
      .update({ current_stock: newStock, avg_cost: newAvg })
      .eq('id', selected.id);
    setBusy(false);
    if (up.error) {
      setError(up.error.message);
      return;
    }
    setQty('');
    setUnitCost('');
    setNote('');
    load();
  }

  const label: Record<Action, string> = {
    purchase: 'Record purchase (stock in)',
    wastage: 'Record wastage / spoilage',
    count: 'Physical stock count',
  };

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900">Stock & Inventory</h1>
        <p className="text-xs text-slate-500">Ingredients, purchases, wastage and stock counts</p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Summary cards */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Ingredients</div>
          <div className="text-2xl font-black">{items.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Stock value (at avg cost)</div>
          <div className="text-2xl font-black">{rs(stockValue)}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Low / out of stock</div>
          <div className={`text-2xl font-black ${lowCount ? 'text-red-600' : ''}`}>{lowCount}</div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Stock action */}
        <form onSubmit={submitAction} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {(['purchase', 'wastage', 'count'] as Action[]).map((a) => (
              <button
                type="button"
                key={a}
                onClick={() => setAction(a)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  action === a ? 'bg-amber-500 text-slate-950' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {a === 'purchase' ? 'Purchase' : a === 'wastage' ? 'Wastage' : 'Stock count'}
              </button>
            ))}
          </div>
          <div className="text-sm font-bold text-slate-900">{label[action]}</div>

          <label className="block text-xs font-semibold text-slate-600">
            Ingredient
            <select
              value={ingredientId}
              onChange={(e) => setIngredientId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select…</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} ({i.current_stock} {i.unit} in stock)
                </option>
              ))}
            </select>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">
              {action === 'count' ? 'Counted quantity' : 'Quantity'} {selected ? `(${selected.unit})` : ''}
              <input
                type="number"
                step="any"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            {action === 'purchase' && (
              <label className="text-xs font-semibold text-slate-600">
                Cost per {selected?.unit ?? 'unit'} (Rs)
                <input
                  type="number"
                  step="any"
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            )}
          </div>

          <label className="block text-xs font-semibold text-slate-600">
            Note (optional)
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="Supplier, reason, etc."
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
          >
            {busy ? 'Saving…' : 'Save'}
          </button>
        </form>

        {/* New ingredient */}
        <form onSubmit={addIngredient} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="text-sm font-bold text-slate-900">Add new ingredient</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-semibold text-slate-600 sm:col-span-3">
              Name
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g. Chicken, Cooking oil"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Unit
              <select
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {UNITS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
              Low-stock alert level
              <input
                type="number"
                step="any"
                value={newReorder}
                onChange={(e) => setNewReorder(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="0"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" /> Add ingredient
          </button>
          <p className="text-[11px] text-slate-400">
            New items start at zero stock. Record a purchase or a stock count to set the opening quantity.
          </p>
        </form>
      </div>

      {/* Stock table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-3">
          <div className="text-sm font-bold text-slate-900">Current stock</div>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search…"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Ingredient</th>
                <th className="px-4 py-2 text-right">In stock</th>
                <th className="px-4 py-2 text-right">Alert at</th>
                <th className="px-4 py-2 text-right">Avg cost</th>
                <th className="px-4 py-2 text-right">Value</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                    Loading…
                  </td>
                </tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                    No ingredients yet.
                  </td>
                </tr>
              )}
              {filtered.map((i) => {
                const low = i.current_stock <= i.reorder_level;
                return (
                  <tr key={i.id} className="border-t border-slate-100">
                    <td className="px-4 py-2 font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        {low && <AlertTriangle className="h-4 w-4 text-red-500" />}
                        {i.name}
                      </span>
                    </td>
                    <td className={`px-4 py-2 text-right font-bold ${low ? 'text-red-600' : ''}`}>
                      {i.current_stock} {i.unit}
                    </td>
                    <td className="px-4 py-2 text-right text-slate-500">
                      {i.reorder_level} {i.unit}
                    </td>
                    <td className="px-4 py-2 text-right">{rs(i.avg_cost)}</td>
                    <td className="px-4 py-2 text-right font-semibold">
                      {rs(Math.max(i.current_stock, 0) * i.avg_cost)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Movement log */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 p-3 text-sm font-bold text-slate-900">
          Recent stock movements
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">When</th>
                <th className="px-4 py-2">Ingredient</th>
                <th className="px-4 py-2">Type</th>
                <th className="px-4 py-2 text-right">Qty</th>
                <th className="px-4 py-2">Note</th>
              </tr>
            </thead>
            <tbody>
              {moves.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                    No movements yet.
                  </td>
                </tr>
              )}
              {moves.map((m) => (
                <tr key={m.id} className="border-t border-slate-100">
                  <td className="px-4 py-2 whitespace-nowrap text-slate-500">
                    {new Date(m.created_at).toLocaleString('en-PK', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </td>
                  <td className="px-4 py-2 font-semibold">{nameOf(m.ingredient_id)}</td>
                  <td className="px-4 py-2 capitalize">{m.type}</td>
                  <td className={`px-4 py-2 text-right font-bold ${m.qty < 0 ? 'text-red-600' : 'text-green-600'}`}>
                    {m.qty > 0 ? '+' : ''}
                    {m.qty} {unitOf(m.ingredient_id)}
                  </td>
                  <td className="px-4 py-2 text-slate-500">{m.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}