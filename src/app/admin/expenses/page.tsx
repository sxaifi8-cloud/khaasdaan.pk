'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Trash2, Plus } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Expense = {
  id: string;
  category: string;
  amount: number;
  paid_on: string;
  note: string | null;
};

const CATEGORIES = [
  'Staff Salary',
  'Rent',
  'Electricity',
  'Gas',
  'Water',
  'Internet & Phone',
  'Maintenance',
  'Packaging',
  'Marketing',
  'Transport',
  'Other',
];

const rs = (n: number) => `Rs ${Math.round(n).toLocaleString('en-PK')}`;

const pad = (n: number) => String(n).padStart(2, '0');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const thisMonth = () => today().slice(0, 7);

function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number);
  const start = `${y}-${pad(m)}-01`;
  const next = new Date(y, m, 1);
  const end = `${next.getFullYear()}-${pad(next.getMonth() + 1)}-01`;
  return { start, end };
}

export default function ExpensesPage() {
  const [month, setMonth] = useState('');
  const [rows, setRows] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [category, setCategory] = useState(CATEGORIES[0]);
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState('');
  const [note, setNote] = useState('');

  // Set current month/date only in the browser (not during prerender)
  useEffect(() => {
    setMonth(thisMonth());
    setPaidOn(today());
  }, []);

  const load = useCallback(async () => {
    if (!month) return;
    setLoading(true);
    setError('');
    const { start, end } = monthRange(month);
    const { data, error } = await supabase
      .from('expenses')
      .select('id, category, amount, paid_on, note')
      .gte('paid_on', start)
      .lt('paid_on', end)
      .order('paid_on', { ascending: false });
    if (error) setError(error.message);
    else setRows((data ?? []).map((r) => ({ ...r, amount: Number(r.amount) })));
    setLoading(false);
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  const total = useMemo(() => rows.reduce((s, r) => s + r.amount, 0), [rows]);

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((r) => map.set(r.category, (map.get(r.category) ?? 0) + r.amount));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  async function addExpense(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(amount);
    if (!value || value <= 0) {
      setError('Enter a valid amount.');
      return;
    }
    if (!paidOn) {
      setError('Choose the date paid.');
      return;
    }
    setSaving(true);
    setError('');
    const { error } = await supabase.from('expenses').insert({
      category,
      amount: value,
      paid_on: paidOn,
      note: note.trim() || null,
    });
    setSaving(false);
    if (error) {
      setError(error.message);
      return;
    }
    setAmount('');
    setNote('');
    load();
  }

  async function removeExpense(id: string) {
    if (!confirm('Delete this expense?')) return;
    const { error } = await supabase.from('expenses').delete().eq('id', id);
    if (error) setError(error.message);
    else setRows((prev) => prev.filter((r) => r.id !== id));
  }

  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Expenses</h1>
          <p className="text-xs text-slate-500">Salary, utilities and other running costs</p>
        </div>
        <label className="text-xs font-semibold text-slate-600">
          Month
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="mt-1 block rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
        </label>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Summary */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-1">
          <div className="text-xs font-semibold text-slate-500">Total this month</div>
          <div className="mt-1 text-3xl font-black text-slate-900">{rs(total)}</div>
          <div className="mt-4 space-y-2">
            {byCategory.length === 0 && (
              <div className="text-xs text-slate-400">No expenses recorded.</div>
            )}
            {byCategory.map(([cat, amt]) => (
              <div key={cat}>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>{cat}</span>
                  <span>{rs(amt)}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                  <div
                    className="h-1.5 rounded-full bg-amber-500"
                    style={{ width: `${total ? (amt / total) * 100 : 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Add form */}
        <form
          onSubmit={addExpense}
          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 lg:col-span-2"
        >
          <div className="text-sm font-bold text-slate-900">Add expense</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-semibold text-slate-600">
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Amount (Rs)
              <input
                type="number"
                min="0"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                placeholder="0"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Date paid
              <input
                type="date"
                value={paidOn}
                onChange={(e) => setPaidOn(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          </div>
          <label className="block text-xs font-semibold text-slate-600">
            Note (optional)
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="e.g. Ali – December salary"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {saving ? 'Saving…' : 'Add expense'}
          </button>
        </form>
      </div>

      {/* List */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2">Date</th>
              <th className="px-4 py-2">Category</th>
              <th className="px-4 py-2">Note</th>
              <th className="px-4 py-2 text-right">Amount</th>
              <th className="px-4 py-2" />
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
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                  No expenses for this month.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100">
                <td className="px-4 py-2 whitespace-nowrap">{r.paid_on}</td>
                <td className="px-4 py-2 font-semibold">{r.category}</td>
                <td className="px-4 py-2 text-slate-500">{r.note}</td>
                <td className="px-4 py-2 text-right font-bold">{rs(r.amount)}</td>
                <td className="px-4 py-2 text-right">
                  <button
                    onClick={() => removeExpense(r.id)}
                    className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}