'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  UtensilsCrossed,
  Globe,
  ChefHat,
  BarChart3,
  ShieldCheck,
  Store,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  Plus,
  Receipt,
  Layers,
  ShoppingBag,
  Phone,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface DashboardMetrics {
  occupiedTables: number;
  totalTables: number;
  activeTakeawayOrders: number;
  activeDeliveryOrders: number;
  kitchenPending: number;
  todayDineInSales: number;
  todayTakeawaySales: number;
  todayDeliverySales: number;
}

interface OrderRecord {
  id: string;
  receipt_number: string;
  receipt_series: 'dine_in' | 'online';
  order_type?: string | null;
  channel: string;
  table_label: string | null;
  customer_name: string | null;
  customer_phone?: string | null;
  status: string;
  payment_status?: string;
  total_amount: number;
  created_at: string;
}

type FulfillmentKind = 'dine_in' | 'takeaway' | 'delivery';

const resolveFulfillmentKind = (order: OrderRecord): FulfillmentKind => {
  const normalizedType = String(order.order_type || '').toLowerCase().trim();
  const normalizedChannel = String(order.channel || '').toLowerCase().trim();

  if (
    normalizedType === 'takeaway' ||
    normalizedType === 'take_away' ||
    normalizedType === 'pickup' ||
    normalizedType === 'pick_up' ||
    normalizedType === 'collection' ||
    normalizedChannel.includes('takeaway') ||
    normalizedChannel.includes('pickup') ||
    normalizedChannel.includes('collection')
  ) {
    return 'takeaway';
  }

  if (
    normalizedType === 'delivery' ||
    order.receipt_series === 'online' ||
    ['website', 'whatsapp', 'foodpanda', 'rider'].some((k) => normalizedChannel.includes(k))
  ) {
    return 'delivery';
  }

  return 'dine_in';
};

export default function PosCommandCenterPage() {
  const [metrics, setMetrics] = useState<DashboardMetrics>({
    occupiedTables: 0,
    totalTables: 0,
    activeTakeawayOrders: 0,
    activeDeliveryOrders: 0,
    kitchenPending: 0,
    todayDineInSales: 0,
    todayTakeawaySales: 0,
    todayDeliverySales: 0,
  });
  const [takeawayOrders, setTakeawayOrders] = useState<OrderRecord[]>([]);
  const [recentOrders, setRecentOrders] = useState<OrderRecord[]>([]);
  const [currentTime, setCurrentTime] = useState<string>('');
  const [connected, setConnected] = useState<boolean>(true);

  const loadDashboardData = useCallback(async () => {
    try {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const [tablesRes, ordersRes] = await Promise.all([
        supabase.from('restaurant_tables').select('id, status').eq('is_active', true),
        supabase
          .from('orders')
          .select(
            'id, receipt_number, receipt_series, order_type, channel, table_label, customer_name, customer_phone, status, payment_status, total_amount, created_at'
          )
          .gte('created_at', todayStart.toISOString())
          .order('created_at', { ascending: false }),
      ]);

      const tables = tablesRes.data || [];
      const orders = (ordersRes.data || []) as OrderRecord[];

      const occupiedTables = tables.filter(
        (t) => t.status !== 'available' && t.status !== 'free'
      ).length;

      const activeTerminalStatuses = ['open', 'pending', 'confirmed', 'preparing', 'ready', 'ready_for_pickup'];
      const closedStatuses = ['completed', 'collected', 'delivered', 'cancelled'];

      const activeTakeawayList = orders.filter(
        (o) => resolveFulfillmentKind(o) === 'takeaway' && !closedStatuses.includes(o.status)
      );

      const activeDeliveryOrders = orders.filter(
        (o) => resolveFulfillmentKind(o) === 'delivery' && !closedStatuses.includes(o.status)
      ).length;

      const kitchenPending = orders.filter((o) =>
        ['open', 'pending', 'confirmed', 'preparing'].includes(o.status)
      ).length;

      let todayDineInSales = 0;
      let todayTakeawaySales = 0;
      let todayDeliverySales = 0;

      orders.forEach((o) => {
        const isSettled = o.payment_status === 'paid' || ['completed', 'collected', 'delivered'].includes(o.status);
        if (!isSettled) return;

        const kind = resolveFulfillmentKind(o);
        const amt = Number(o.total_amount || 0);

        if (kind === 'takeaway') todayTakeawaySales += amt;
        else if (kind === 'delivery') todayDeliverySales += amt;
        else todayDineInSales += amt;
      });

      setMetrics({
        occupiedTables,
        totalTables: tables.length,
        activeTakeawayOrders: activeTakeawayList.length,
        activeDeliveryOrders,
        kitchenPending,
        todayDineInSales,
        todayTakeawaySales,
        todayDeliverySales,
      });

      setTakeawayOrders(activeTakeawayList);
      setRecentOrders(orders.slice(0, 8));
      setConnected(true);
    } catch {
      setConnected(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();

    const updateClock = () => {
      setCurrentTime(
        new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    };
    updateClock();
    const clockInterval = setInterval(updateClock, 1000);

    const channel = supabase
      .channel('pos-command-center')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () =>
        loadDashboardData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'restaurant_tables' },
        () => loadDashboardData()
      )
      .subscribe();

    return () => {
      clearInterval(clockInterval);
      supabase.removeChannel(channel);
    };
  }, [loadDashboardData]);

  const modules = [
    {
      title: 'Dine-In Table Floor',
      subtitle: 'Table-wise punching, table shifting & DIN- billing',
      href: '/pos/tables',
      icon: UtensilsCrossed,
      accent: 'text-amber-600 bg-amber-50 border-amber-200',
      badge: `${metrics.occupiedTables}/${metrics.totalTables} Active`,
      shortcut: 'F1',
    },
    {
      title: 'Takeaway & Collection Desk',
      subtitle: 'Counter pickups, customer call-when-ready & packing queue',
      href: '/pos/online',
      icon: ShoppingBag,
      accent: 'text-sky-700 bg-sky-50 border-sky-200',
      badge: `${metrics.activeTakeawayOrders} Pickup`,
      shortcut: 'F2',
    },
    {
      title: 'Online & Delivery Desk',
      subtitle: 'Website, WhatsApp & Foodpanda home delivery orders',
      href: '/pos/online',
      icon: Globe,
      accent: 'text-emerald-600 bg-emerald-50 border-emerald-200',
      badge: `${metrics.activeDeliveryOrders} Delivery`,
      shortcut: 'F3',
    },
    {
      title: 'Kitchen Display (KDS)',
      subtitle: 'Real-time station tickets & prep status progression',
      href: '/kitchen',
      icon: ChefHat,
      accent: 'text-rose-600 bg-rose-50 border-rose-200',
      badge: `${metrics.kitchenPending} In Queue`,
      shortcut: 'F4',
    },
    {
      title: 'Menu, Variants & Deals',
      subtitle: 'Product photos, sizes, add-ons, combos & stock toggle',
      href: '/admin/menu',
      icon: Layers,
      accent: 'text-indigo-600 bg-indigo-50 border-indigo-200',
      badge: 'Catalog',
      shortcut: 'F5',
    },
    {
      title: 'Sales & Financial Reports',
      subtitle: 'Dine-In, Takeaway/Collection, Delivery & Foodpanda ledgers',
      href: '/admin/reports',
      icon: BarChart3,
      accent: 'text-violet-600 bg-violet-50 border-violet-200',
      badge: 'Audit Ready',
      shortcut: 'F6',
    },
    {
      title: 'Role Settings & PINs',
      subtitle: 'Manage staff accounts, roles & 4–6 digit login PINs',
      href: '/admin/settings',
      icon: ShieldCheck,
      accent: 'text-amber-700 bg-amber-50 border-amber-200',
      badge: 'Staff PINs',
      shortcut: 'F7',
    },
    {
      title: 'Public Website (khaasdaan.com)',
      subtitle: 'Live customer ordering storefront & menu preview',
      href: '/',
      icon: Store,
      accent: 'text-slate-700 bg-slate-100 border-slate-300',
      badge: 'khaasdaan.com',
      shortcut: 'F8',
    },
  ];

  const getFulfillmentBadge = (order: OrderRecord) => {
    const kind = resolveFulfillmentKind(order);
    if (kind === 'takeaway') {
      return {
        label: 'Takeaway / Collection',
        className: 'bg-sky-100 text-sky-800 border border-sky-200',
      };
    }
    if (kind === 'delivery') {
      return {
        label: 'Online Delivery',
        className: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
      };
    }
    return {
      label: 'Dine-In',
      className: 'bg-amber-100 text-amber-800 border border-amber-200',
    };
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
      {/* Top Enterprise Header Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white px-6 py-3.5 shadow-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 font-black text-amber-400 text-lg">
              K
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
                  KHAASDAAN POS
                </h1>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 border border-slate-200">
                  khaasdaan.com
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Main Satiana Road Branch • Dine-In, Takeaway/Collection &amp; Dispatch Terminal
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
              <span
                className={`h-2 w-2 rounded-full ${
                  connected ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
              />
              <span>{connected ? 'Supabase Realtime Synced' : 'Offline'}</span>
            </div>

            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs font-semibold text-slate-700">
              <Clock className="h-3.5 w-3.5 text-slate-500" />
              <span>{currentTime || '--:--:--'}</span>
            </div>

            <Link
              href="/pos/tables"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 transition"
            >
              <Plus className="h-4 w-4 text-amber-400" />
              <span>Open POS Floor</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 p-6">
        {/* Live KPI Strip */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Occupied Tables
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-extrabold text-slate-900">
                {metrics.occupiedTables}{' '}
                <span className="text-sm font-medium text-slate-400">
                  / {metrics.totalTables}
                </span>
              </span>
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                Dine-In
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Settled today: <strong>Rs. {metrics.todayDineInSales.toLocaleString()}</strong>
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Active Takeaway / Collection
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-extrabold text-slate-900">
                {metrics.activeTakeawayOrders}
              </span>
              <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700">
                Counter Pickup
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Settled today: <strong>Rs. {metrics.todayTakeawaySales.toLocaleString()}</strong>
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Active Delivery Orders
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-extrabold text-slate-900">
                {metrics.activeDeliveryOrders}
              </span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                Home Dispatch
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Settled today: <strong>Rs. {metrics.todayDeliverySales.toLocaleString()}</strong>
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Settled Sales Today
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-extrabold text-slate-900">
                Rs.{' '}
                {(
                  metrics.todayDineInSales +
                  metrics.todayTakeawaySales +
                  metrics.todayDeliverySales
                ).toLocaleString()}
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                {metrics.kitchenPending} KDS
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Combined Dine-In, Takeaway &amp; Delivery
            </p>
          </div>
        </section>

        {/* Dedicated Takeaway / Collection Live Grid */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700 border border-sky-200">
                <ShoppingBag className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
                  Takeaway / Collection Queue
                </h2>
                <p className="text-xs text-slate-500">
                  Orders awaiting preparation, packing, or customer counter collection
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-800">
                {takeawayOrders.length} Active Pickups
              </span>
              <Link
                href="/pos/online"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 transition"
              >
                <span>Manage Queue</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {takeawayOrders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-7 text-center text-xs text-slate-500">
              No active takeaway or collection orders right now. Any new pickup or counter collection order appears here automatically.
            </div>
          ) : (
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {takeawayOrders.map((order) => {
                const isReady = ['ready', 'ready_for_pickup'].includes(order.status);
                return (
                  <Link
                    key={order.id}
                    href="/pos/online"
                    className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 transition hover:border-sky-500 hover:bg-white hover:shadow-xs"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-extrabold text-slate-900">
                          {order.receipt_number}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            isReady
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {order.status.replace(/_/g, ' ')}
                        </span>
                      </div>

                      <div className="text-sm font-bold text-slate-900 truncate">
                        {order.customer_name || 'Counter Pickup Guest'}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="uppercase font-semibold">
                          {order.channel.replace(/_/g, ' ')}
                        </span>
                        {order.customer_phone && (
                          <span className="inline-flex items-center gap-1 font-mono text-slate-600">
                            <Phone className="h-3 w-3 text-slate-400" />
                            {order.customer_phone}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3.5 flex items-center justify-between border-t border-slate-200/80 pt-2.5">
                      <span className="text-xs font-extrabold text-slate-900">
                        Rs. {Number(order.total_amount).toLocaleString()}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 group-hover:underline">
                        <span>Open Ticket</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Terminal Modules Grid */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600">
              Terminal Modules
            </h2>
            <span className="text-xs text-slate-400">
              Click any module to launch workspace
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {modules.map((mod) => {
              const Icon = mod.icon;
              return (
                <Link
                  key={`${mod.title}-${mod.shortcut}`}
                  href={mod.href}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:-translate-y-0.5 hover:border-slate-900 hover:shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div
                        className={`flex h-11 w-11 items-center justify-center rounded-xl border ${mod.accent}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          {mod.badge}
                        </span>
                        <span className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-400">
                          {mod.shortcut}
                        </span>
                      </div>
                    </div>

                    <h3 className="mt-4 flex items-center justify-between text-base font-bold text-slate-900">
                      <span>{mod.title}</span>
                      <ArrowUpRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-slate-900" />
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">
                      {mod.subtitle}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Live Today's Orders Feed */}
        <section className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-slate-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Recent Orders Today (Live Stream)
              </h2>
            </div>
            <Link
              href="/admin/reports"
              className="text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              View Full Ledger →
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No orders punched today yet. Open <strong>Dine-In Table Floor</strong> or{' '}
              <strong>Online &amp; Delivery Desk</strong> to create your first order.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5">Receipt #</th>
                    <th className="px-5 py-2.5">Fulfillment</th>
                    <th className="px-5 py-2.5">Table / Customer</th>
                    <th className="px-5 py-2.5">Channel</th>
                    <th className="px-5 py-2.5">Status</th>
                    <th className="px-5 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentOrders.map((order) => {
                    const badge = getFulfillmentBadge(order);
                    return (
                      <tr key={order.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-mono font-bold text-slate-900">
                          {order.receipt_number}
                        </td>
                        <td className="px-5 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-5 py-3 font-medium text-slate-700">
                          {order.table_label || order.customer_name || 'Walk-In / Guest'}
                        </td>
                        <td className="px-5 py-3 uppercase text-slate-500">
                          {order.channel.replace(/_/g, ' ')}
                        </td>
                        <td className="px-5 py-3">
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-semibold capitalize text-slate-700">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            {order.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right font-bold text-slate-900">
                          Rs. {Number(order.total_amount).toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}