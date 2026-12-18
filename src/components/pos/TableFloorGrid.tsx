'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Users,
  ArrowRightLeft,
  Printer,
  PlusCircle,
  UtensilsCrossed,
  Plus,
  X,
  Pencil,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { offlineDb } from '@/lib/offlineDb';
import ShiftTableModal, { RestaurantTable } from './ShiftTableModal';

interface TableWithOrder extends RestaurantTable {
  sort_order?: number;
  orders?: {
    id: string;
    receipt_number: string;
    total_amount: number;
    opened_at: string;
  } | null;
}

interface TableFormValues {
  number: string;
  name: string;
  area: string;
  capacity: number;
}

const EMPTY_FORM: TableFormValues = {
  number: '',
  name: '',
  area: 'Main Hall',
  capacity: 4,
};

export default function TableFloorGrid({ staffName = 'Cashier' }: { staffName?: string }) {
  const router = useRouter();
  const [tables, setTables] = useState<TableWithOrder[]>([]);
  const [selectedArea, setSelectedArea] = useState<string>('ALL');
  const [shiftSourceTable, setShiftSourceTable] = useState<RestaurantTable | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Create / edit modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingTable, setEditingTable] = useState<TableWithOrder | null>(null);
  const [form, setForm] = useState<TableFormValues>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingTable, setSavingTable] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<TableWithOrder | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isOffline = () => typeof navigator !== 'undefined' && !navigator.onLine;

  const fetchTables = useCallback(async () => {
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
    const localOrdersList = await offlineDb.local_orders.toArray();
    const localOrdersById = new Map(localOrdersList.map((o) => [o.id, o]));
    const pendingOutboxCount = await offlineDb.sync_outbox.count();

    if (isOnline) {
      const { data, error } = await supabase
        .from('restaurant_tables')
        .select(`
          id,
          table_number,
          table_name,
          floor_area,
          capacity,
          sort_order,
          status,
          active_order_id,
          orders:active_order_id (
            id,
            receipt_number,
            total_amount,
            opened_at
          )
        `)
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      if (!error && data) {
        const cloudRows = data as unknown as TableWithOrder[];

        if (pendingOutboxCount === 0) {
          await offlineDb.restaurant_tables.clear();
          // capacity/sort_order are cached so edit + offline floor stay accurate.
          // Cast: LocalTable may not declare these yet — add them to the interface to drop it.
          await offlineDb.restaurant_tables.bulkPut(
            cloudRows.map((t) => ({
              id: t.id,
              table_number: t.table_number,
              table_name: t.table_name,
              floor_area: t.floor_area || 'Main Hall',
              status: t.status,
              active_order_id: t.active_order_id,
              capacity: t.capacity,
              sort_order: t.sort_order ?? 0,
            })) as any[]
          );
          setTables(cloudRows);
          setLoading(false);
          return;
        }
      }
    }

    const cachedTables = await offlineDb.restaurant_tables.toArray();
    const merged: TableWithOrder[] = cachedTables.map((ct) => {
      const cached = ct as unknown as { capacity?: number; sort_order?: number };
      const activeLocOrd = ct.active_order_id
        ? localOrdersById.get(ct.active_order_id)
        : undefined;
      const normalizedStatus = (
        ct.status === 'free' ? 'available' : ct.status
      ) as RestaurantTable['status'];

      return {
        id: ct.id,
        table_number: ct.table_number,
        table_name: ct.table_name,
        floor_area: ct.floor_area || 'Main Hall',
        capacity: cached.capacity ?? 4,
        sort_order: cached.sort_order ?? 0,
        status: normalizedStatus,
        active_order_id: ct.active_order_id,
        orders: activeLocOrd
          ? {
              id: activeLocOrd.id,
              receipt_number: activeLocOrd.receipt_number,
              total_amount: activeLocOrd.total_amount,
              opened_at: activeLocOrd.opened_at,
            }
          : null,
      };
    });

    if (merged.length > 0) {
      setTables(merged);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchTables();

    const channel = supabase
      .channel('pos-tables-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'restaurant_tables' },
        () => fetchTables()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => fetchTables()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchTables]);

  const openAdd = () => {
    if (isOffline()) {
      alert('Adding tables needs an internet connection.');
      return;
    }
    setEditingTable(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setShowFormModal(true);
  };

  const openEdit = (table: TableWithOrder) => {
    if (isOffline()) {
      alert('Editing tables needs an internet connection.');
      return;
    }
    setEditingTable(table);
    setForm({
      number: table.table_number,
      name: table.table_name,
      area: table.floor_area || 'Main Hall',
      capacity: Number(table.capacity) || 4,
    });
    setFormError(null);
    setShowFormModal(true);
  };

  const closeFormModal = () => {
    if (savingTable) return;
    setShowFormModal(false);
    setEditingTable(null);
    setFormError(null);
  };

  const handleSaveTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.number.trim() || !form.name.trim()) return;
    if (isOffline()) {
      setFormError('You are offline. Reconnect to save table changes.');
      return;
    }

    setSavingTable(true);
    setFormError(null);

    const payload = {
      table_number: form.number.trim().toUpperCase(),
      table_name: form.name.trim(),
      floor_area: form.area.trim() || 'Main Hall',
      capacity: Math.max(1, Number(form.capacity) || 1),
    };

    if (editingTable) {
      const { error } = await supabase
        .from('restaurant_tables')
        .update(payload)
        .eq('id', editingTable.id);

      setSavingTable(false);

      if (error) {
        setFormError(
          error.code === '23505'
            ? `Table code "${payload.table_number}" is already used by another table.`
            : error.message
        );
        return;
      }

      // Keep the offline mirror in sync so the floor is correct without a refetch.
      await offlineDb.restaurant_tables
        .update(editingTable.id, payload as any)
        .catch(() => {});

      setShowFormModal(false);
      setEditingTable(null);
      fetchTables();
      return;
    }

    const nextSortOrder =
      tables.reduce((max, t) => Math.max(max, t.sort_order ?? 0), 0) + 1;

    const { error } = await supabase.from('restaurant_tables').insert({
      ...payload,
      sort_order: nextSortOrder,
      is_active: true,
    });

    if (error?.code === '23505') {
      // Code is taken by a soft-deleted table — revive it with the new details
      // instead of leaving the user stuck on a unique-violation.
      const { error: restoreError } = await supabase
        .from('restaurant_tables')
        .update({ ...payload, is_active: true })
        .eq('table_number', payload.table_number)
        .eq('is_active', false);

      setSavingTable(false);

      if (restoreError) {
        setFormError(`Table code "${payload.table_number}" already exists.`);
        return;
      }

      setShowFormModal(false);
      fetchTables();
      return;
    }

    setSavingTable(false);

    if (error) {
      setFormError(error.message);
      return;
    }

    setShowFormModal(false);
    fetchTables();
  };

  const requestDelete = (table: TableWithOrder) => {
    if (isOffline()) {
      alert('Deleting tables needs an internet connection.');
      return;
    }
    if (table.active_order_id) {
      alert('This table has a running order. Settle or shift it first.');
      return;
    }
    setDeleteTarget(table);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);

    // Soft delete: orders/receipts still reference this row.
    const { error } = await supabase
      .from('restaurant_tables')
      .update({ is_active: false })
      .eq('id', deleteTarget.id);

    if (error) {
      setDeleting(false);
      alert(error.message);
      return;
    }

    await offlineDb.restaurant_tables.delete(deleteTarget.id).catch(() => {});

    setDeleting(false);
    setDeleteTarget(null);
    fetchTables();
  };

  const areas = ['ALL', ...Array.from(new Set(tables.map((t) => t.floor_area || 'Main Hall')))];
  const filteredTables =
    selectedArea === 'ALL'
      ? tables
      : tables.filter((t) => (t.floor_area || 'Main Hall') === selectedArea);

  const statusStyles: Record<string, string> = {
    available: 'border-emerald-300 bg-white hover:border-emerald-500',
    occupied: 'border-rose-400 bg-rose-50/70 hover:border-rose-600',
    bill_requested: 'border-amber-400 bg-amber-50 hover:border-amber-600',
    reserved: 'border-indigo-300 bg-indigo-50/60 hover:border-indigo-500',
  };

  const badgeStyles: Record<string, string> = {
    available: 'bg-emerald-600 text-white',
    occupied: 'bg-rose-600 text-white',
    bill_requested: 'bg-amber-600 text-white',
    reserved: 'bg-indigo-600 text-white',
  };

  return (
    <div className="space-y-5">
      {/* Header & Area Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900">
              Dine-In Table Floor
            </h1>
            <p className="text-xs text-slate-500">
              Select a table to punch items, shift tables, or print DIN- receipts
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {areas.map((area) => (
            <button
              key={area}
              type="button"
              onClick={() => setSelectedArea(area)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                selectedArea === area
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {area === 'ALL' ? `All Tables (${tables.length})` : area}
            </button>
          ))}

          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Table</span>
          </button>
        </div>
      </div>

      {/* Tables Grid */}
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading tables...</div>
      ) : filteredTables.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white py-12 text-center">
          <p className="text-sm font-semibold text-slate-700">No tables in this area</p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-3 inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add your first table</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
          {filteredTables.map((table) => {
            const isOccupied = Boolean(table.active_order_id);
            return (
              <div
                key={table.id}
                className={`flex flex-col justify-between rounded-xl border-2 p-4 shadow-2xs transition ${
                  statusStyles[table.status] || statusStyles.available
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-lg font-extrabold text-slate-900">
                      {table.table_number}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        badgeStyles[table.status] || badgeStyles.available
                      }`}
                    >
                      {table.status.replace('_', ' ')}
                    </span>
                  </div>

                  <p className="mt-0.5 text-xs font-semibold text-slate-700">
                    {table.table_name}
                  </p>
                  <p className="text-[11px] text-slate-400">{table.floor_area}</p>

                  <div className="mt-2 flex items-center gap-1 text-xs text-slate-500">
                    <Users className="h-3.5 w-3.5" />
                    <span>{table.capacity} Seats</span>
                  </div>

                  {isOccupied && table.orders && (
                    <div className="mt-3 rounded-lg border border-rose-200 bg-white p-2.5">
                      <div className="font-mono text-[11px] font-bold text-rose-700">
                        {table.orders.receipt_number}
                      </div>
                      <div className="text-base font-extrabold text-slate-900">
                        Rs. {Number(table.orders.total_amount).toLocaleString()}
                      </div>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="mt-4 space-y-1.5">
                  <button
                    type="button"
                    onClick={() => router.push(`/pos/punch?tableId=${table.id}`)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <PlusCircle className="h-3.5 w-3.5 text-amber-400" />
                    <span>{isOccupied ? 'Add Items / Settle' : 'Punch Order'}</span>
                  </button>

                  {isOccupied && table.active_order_id && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShiftSourceTable(table)}
                        className="flex items-center justify-center gap-1 rounded-lg border border-amber-400 bg-amber-100 px-2 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-200"
                      >
                        <ArrowRightLeft className="h-3 w-3" />
                        <span>Shift</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          window.open(
                            `/print/dine-in/${table.active_order_id}`,
                            '_blank',
                            'width=380,height=650'
                          )
                        }
                        className="flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-slate-100"
                      >
                        <Printer className="h-3 w-3" />
                        <span>Receipt</span>
                      </button>
                    </div>
                  )}

                  {/* Table management */}
                  <div className="flex items-center justify-end gap-1 border-t border-slate-200/70 pt-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(table)}
                      title="Edit table"
                      aria-label={`Edit ${table.table_number}`}
                      className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-slate-700"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => requestDelete(table)}
                      disabled={isOccupied}
                      title={
                        isOccupied
                          ? 'Settle or shift the running order first'
                          : 'Delete table'
                      }
                      aria-label={`Delete ${table.table_number}`}
                      className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Shift Table Modal */}
      <ShiftTableModal
        isOpen={Boolean(shiftSourceTable)}
        sourceTable={shiftSourceTable}
        allTables={tables}
        staffName={staffName}
        onClose={() => setShiftSourceTable(null)}
        onSuccess={fetchTables}
      />

      {/* Add / Edit Table Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingTable ? `Edit Table ${editingTable.table_number}` : 'Add New Table'}
              </h2>
              <button
                type="button"
                onClick={closeFormModal}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTable} className="mt-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Table Code (e.g. T-05, VIP-1)
                </label>
                <input
                  required
                  value={form.number}
                  onChange={(e) => setForm({ ...form, number: e.target.value })}
                  placeholder="T-05"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700">Table Name</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Table 5"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">Floor / Hall</label>
                  <input
                    value={form.area}
                    onChange={(e) => setForm({ ...form, area: e.target.value })}
                    placeholder="Main Hall"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">Seats</label>
                  <input
                    type="number"
                    min={1}
                    value={form.capacity}
                    onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>

              {formError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {formError}
                </p>
              )}

              {editingTable?.active_order_id && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                  This table has a running order. Renaming it is safe; the order is
                  unaffected.
                </p>
              )}

              <button
                type="submit"
                disabled={savingTable}
                className="w-full rounded-lg bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {savingTable
                  ? 'Saving...'
                  : editingTable
                  ? 'Save Changes'
                  : 'Save Table'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Delete {deleteTarget.table_number}?
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  <span className="font-semibold">{deleteTarget.table_name}</span> will be
                  removed from the floor. Past orders and printed receipts are kept.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="rounded-lg border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                className="rounded-lg bg-rose-600 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete Table'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
