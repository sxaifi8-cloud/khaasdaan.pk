// FILE: app/pos/punch/page.tsx
// POS order screen: product photo catalog (left) + customer details, charges & cart (right).
// Replace your existing app/pos/punch/page.tsx with this file.
//
// NEW in this version
//  - "Order taken by" (waiter / cashier) selector for Dine-In, Takeaway, Walk-In and Delivery.
//    Waiter names are kept in a list on this device (add / remove), the last one used is remembered.
//    The name is saved in orders.punched_by, so the KOT and receipt pages can print it.
//  - Movable categories: press "Arrange", then drag or use the left/right arrows (saved on this device)
//  - Left/right scroll buttons on the category bar
//  - Up/down scroll buttons for the product list and the order panel
//  - Customer name / phone are OPTIONAL. Only a delivery address is required.

'use client';

import React, { useEffect, useState, useCallback, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Plus,
  Minus,
  Trash2,
  Printer,
  CheckCircle2,
  UtensilsCrossed,
  Search,
  Sparkles,
  ImageIcon,
  ChefHat,
  ShoppingBag,
  Store,
  User,
  UserCheck,
  Phone,
  Bike,
  MapPin,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ArrowLeftRight,
  Check,
  RotateCcw,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  offlineDb,
  hydrateLocalCacheFromCloud,
  flushSyncOutbox,
  type CachedMenuItem,
  type LocalOrderRecord,
} from '@/lib/offlineDb';
import { applyDiscount } from '@/lib/pricing';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type OrderType = 'dine_in' | 'takeaway' | 'walk_in' | 'delivery';
type ChargeMode = 'amount' | 'percent';
type PayMethod = 'cash' | 'card' | 'bank_transfer';

interface MenuVariant {
  id: string;
  label: string;
  price: number;
  sort_order?: number;
  original?: number;
}

interface MenuEntry {
  id: string;
  name: string;
  category: string;
  kitchen_station: string;
  base_price: number;
  image_url: string | null;
  is_deal?: boolean;
  variants: MenuVariant[];
}

interface CartLine {
  key: string;
  item_ref: string;
  menu_item_id: string | null;
  variant_id: string | null;
  deal_id: string | null;
  item_name: string;
  variant_name: string | null;
  kitchen_station: string;
  quantity: number;
  unit_price: number;
  modifiers_total: number;
  item_notes: string;
}

interface ActiveTableInfo {
  id: string;
  table_number: string;
  table_name: string;
  floor_area: string;
  status: string;
  active_order_id: string | null;
}

interface ActiveOrderRecord {
  id: string;
  receipt_number: string;
  subtotal: number;
  discount_amount: number;
  service_charge: number;
  tax_amount: number;
  total_amount: number;
  payment_status: string;
  items: {
    id: string;
    item_name: string;
    variant_name: string | null;
    quantity: number;
    unit_price: number;
    line_total: number;
    item_notes: string | null;
    kot_status: string;
  }[];
}

/* ------------------------------------------------------------------ */
/* Settings for takeaway / walk-in / delivery orders (counter orders)  */
/* If Supabase rejects a counter order, the error is shown on screen.  */
/* These values are the ones to adjust to match your orders table.     */
/* ------------------------------------------------------------------ */

const COUNTER_CONFIG = {
  // Values below match the check constraints on your orders table:
  //   channel        -> pos_table | pos_takeaway | website | whatsapp | foodpanda | ...
  //   order_type     -> dine_in | takeaway | delivery
  //   receipt_series -> dine_in | online
  receiptSeries: 'online',
  channel: 'pos_takeaway',
  // If your orders table allows a dedicated delivery channel (e.g. 'pos_delivery'), put it here:
  channelDelivery: 'pos_takeaway',
  orderTypeTakeaway: 'takeaway',
  orderTypeWalkIn: 'takeaway', // walk-in is stored as takeaway; the name "Walk-in Customer" and WLK- receipt prefix tell them apart
  orderTypeDelivery: 'delivery',
  prefixTakeaway: 'TKW',
  prefixWalkIn: 'WLK',
  prefixDelivery: 'DLV',
};

/** Defaults pre-filled in the charge boxes (0 = empty). Example: set to '5' for a 5% service charge. */
const DEFAULT_SERVICE_VALUE = '4';
const DEFAULT_SERVICE_MODE: ChargeMode = 'percent';
const DEFAULT_DELIVERY_FEE = '';

/** true = an order cannot be placed until a waiter / order taker is chosen. */
const REQUIRE_WAITER = false;
/** Used for punched_by only when REQUIRE_WAITER is false and nobody was chosen. */
const FALLBACK_STAFF_NAME = 'Counter Staff';

const ORDER_TYPES: { value: OrderType; label: string; icon: React.ElementType }[] = [
  { value: 'dine_in', label: 'Dine-In', icon: UtensilsCrossed },
  { value: 'takeaway', label: 'Takeaway', icon: ShoppingBag },
  { value: 'walk_in', label: 'Walk-In', icon: Store },
  { value: 'delivery', label: 'Delivery', icon: Bike },
];

/* ------------------------------------------------------------------ */
/* Starter menu (shown only when no live or cached menu exists)        */
/* ------------------------------------------------------------------ */

const STARTER_MENU: MenuEntry[] = [
  {
    id: 'starter-karahi',
    name: 'Khaasdaan Chicken Karahi',
    category: 'Karahi & Handi',
    kitchen_station: 'grill',
    base_price: 1650,
    image_url: null,
    variants: [
      { id: 'v-half', label: 'Half', price: 1650 },
      { id: 'v-full', label: 'Full', price: 3100 },
    ],
  },
  {
    id: 'starter-mutton',
    name: 'Mutton Shinwari Karahi',
    category: 'Karahi & Handi',
    kitchen_station: 'grill',
    base_price: 2600,
    image_url: null,
    variants: [
      { id: 'v-m-half', label: 'Half', price: 2600 },
      { id: 'v-m-full', label: 'Full', price: 4950 },
    ],
  },
  {
    id: 'starter-bbq',
    name: 'Malai Boti Platter',
    category: 'BBQ & Grill',
    kitchen_station: 'grill',
    base_price: 1250,
    image_url: null,
    variants: [
      { id: 'v-b-8pc', label: '8 Pcs', price: 1250 },
      { id: 'v-b-16pc', label: '16 Pcs', price: 2350 },
    ],
  },
  {
    id: 'starter-burger',
    name: 'Crunch Zinger Burger',
    category: 'Fast Food',
    kitchen_station: 'fryer',
    base_price: 690,
    image_url: null,
    variants: [
      { id: 'v-z-reg', label: 'Regular', price: 690 },
      { id: 'v-z-jumbo', label: 'Cheese Jumbo', price: 890 },
    ],
  },
  {
    id: 'starter-deal1',
    name: 'Family Dastarkhwan Deal',
    category: 'Deals',
    kitchen_station: 'main',
    base_price: 3990,
    image_url: null,
    is_deal: true,
    variants: [{ id: 'v-d1', label: 'Full Karahi + 6 Naan + 1.5L Drink', price: 3990 }],
  },
  {
    id: 'starter-naan',
    name: 'Roghni Naan / Tandoori Roti',
    category: 'Breads & Sides',
    kitchen_station: 'main',
    base_price: 90,
    image_url: null,
    variants: [
      { id: 'v-roti', label: 'Tandoori Roti', price: 50 },
      { id: 'v-naan', label: 'Roghni Naan', price: 90 },
    ],
  },
  {
    id: 'starter-drink',
    name: 'Cold Drink / Mint Margarita',
    category: 'Beverages',
    kitchen_station: 'drinks',
    base_price: 220,
    image_url: null,
    variants: [
      { id: 'v-can', label: 'Can / Glass', price: 220 },
      { id: 'v-15l', label: '1.5L Bottle', price: 320 },
    ],
  },
];

/** Where the cashier's category order is remembered (per browser / device). */
const CATEGORY_ORDER_KEY = 'pos.punch.categoryOrder';
/** Where the waiter list and the last chosen waiter are remembered (per browser / device). */
const WAITER_LIST_KEY = 'pos.punch.waiters';
const WAITER_LAST_KEY = 'pos.punch.lastWaiter';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function mapCachedMenu(rows: CachedMenuItem[]): MenuEntry[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category || 'General',
    kitchen_station: row.kitchen_station || 'main',
    base_price: applyDiscount(Number(row.base_price || 0), row.description),
    image_url: row.image_url || null,
    is_deal: Boolean(row.is_deal),
    variants:
      row.variants && row.variants.length > 0
        ? row.variants.map((v) => ({
            id: v.id,
            label: v.label,
            price: applyDiscount(Number(v.price), row.description),
            original: Number(v.price),
          }))
        : [
            {
              id: `${row.id}-default`,
              label: 'Standard',
              price: applyDiscount(Number(row.base_price || 0), row.description),
              original: Number(row.base_price || 0),
            },
          ],
  }));
}

function createLocalUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Keep only characters that belong in a phone number. */
function cleanPhone(value: string): string {
  return value.replace(/[^\d+\-\s]/g, '').slice(0, 20);
}

function money(n: number): string {
  return `Rs. ${Math.round(Number(n) || 0).toLocaleString()}`;
}

/** Turns a typed value (Rs or %) into a rupee amount. Never below 0, never above `cap`. */
function calcCharge(mode: ChargeMode, rawValue: string, base: number, cap?: number): number {
  const v = Math.max(0, Number(rawValue) || 0);
  let amount = mode === 'percent' ? (base * Math.min(v, 100)) / 100 : v;
  amount = Math.round(amount);
  if (typeof cap === 'number') amount = Math.min(amount, Math.max(0, cap));
  return amount;
}

/** Saves customer name/phone on an order. Returns a warning text, or null when all saved. */
async function saveContactToOrder(
  orderId: string,
  name: string,
  phone: string
): Promise<string | null> {
  if (!name && !phone) return null;

  const full = await supabase
    .from('orders')
    .update({ customer_name: name || null, customer_phone: phone || null })
    .eq('id', orderId);
  if (!full.error) return null;

  if (/customer_phone/i.test(full.error.message)) {
    if (name) {
      const nameOnly = await supabase
        .from('orders')
        .update({ customer_name: name })
        .eq('id', orderId);
      if (nameOnly.error) return `Customer details could not be saved: ${nameOnly.error.message}`;
    }
    return phone
      ? 'Customer phone was not saved because the orders table has no customer_phone column.'
      : null;
  }

  return `Customer details could not be saved: ${full.error.message}`;
}

/** Saves the waiter / order taker on an order. Returns a warning text, or null when saved. */
async function saveWaiterToOrder(orderId: string, waiter: string): Promise<string | null> {
  if (!waiter) return null;
  const res = await supabase.from('orders').update({ punched_by: waiter }).eq('id', orderId);
  if (!res.error) return null;
  return `Waiter name could not be saved: ${res.error.message}`;
}

/** Saves the delivery address. Returns a warning text, or null when saved. */
async function saveDeliveryAddress(orderId: string, address: string): Promise<string | null> {
  if (!address) return null;
  const res = await supabase.from('orders').update({ delivery_address: address }).eq('id', orderId);
  if (!res.error) return null;
  if (/delivery_address/i.test(res.error.message)) {
    return 'Delivery address was not saved because the orders table has no delivery_address column.';
  }
  return `Delivery address could not be saved: ${res.error.message}`;
}

/* ------------------------------------------------------------------ */
/* Small UI pieces                                                     */
/* ------------------------------------------------------------------ */

function ChargeField({
  label,
  mode,
  value,
  onModeChange,
  onValueChange,
  hint,
}: {
  label: string;
  mode: ChargeMode;
  value: string;
  onModeChange: (m: ChargeMode) => void;
  onValueChange: (v: string) => void;
  hint?: string;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label className="text-[11px] font-bold text-slate-600">{label}</label>
        {hint && <span className="text-[11px] font-semibold text-slate-400">{hint}</span>}
      </div>
      <div className="flex overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-amber-500">
        <input
          type="number"
          inputMode="decimal"
          min={0}
          value={value}
          placeholder="0"
          onChange={(e) => onValueChange(e.target.value)}
          className="h-10 min-w-0 flex-1 bg-transparent px-2.5 text-sm font-semibold focus:outline-none"
        />
        <div className="flex shrink-0 border-l border-slate-200 bg-slate-50 p-0.5">
          {(['amount', 'percent'] as ChargeMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onModeChange(m)}
              className={`rounded-md px-2.5 text-xs font-extrabold ${
                mode === m ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-white'
              }`}
            >
              {m === 'amount' ? 'Rs' : '%'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function TotalsBox({
  subtotal,
  discount,
  service,
  delivery,
  total,
  totalLabel = 'Total',
}: {
  subtotal: number;
  discount: number;
  service: number;
  delivery?: number;
  total: number;
  totalLabel?: string;
}) {
  const Row = ({ label, value, minus }: { label: string; value: number; minus?: boolean }) => (
    <div className="flex items-center justify-between text-xs text-slate-600">
      <span>{label}</span>
      <span className={`font-semibold ${minus ? 'text-rose-600' : 'text-slate-800'}`}>
        {minus ? '− ' : ''}
        {money(value)}
      </span>
    </div>
  );

  return (
    <div className="space-y-1.5 rounded-xl bg-slate-50 p-3">
      <Row label="Subtotal" value={subtotal} />
      {discount > 0 && <Row label="Discount" value={discount} minus />}
      {service > 0 && <Row label="Service charge" value={service} />}
      {!!delivery && delivery > 0 && <Row label="Delivery fee" value={delivery} />}
      <div className="flex items-center justify-between border-t border-dashed border-slate-300 pt-2">
        <span className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
          {totalLabel}
        </span>
        <span className="text-xl font-black tabular-nums text-slate-900">{money(total)}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Scrolling + category bar                                            */
/* ------------------------------------------------------------------ */

/** Tracks whether an element can scroll further in either direction. */
function useScrollEdges(axis: 'x' | 'y') {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const pos = axis === 'x' ? el.scrollLeft : el.scrollTop;
    const max =
      axis === 'x' ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
    const next = { start: pos > 2, end: pos < max - 2 };
    setEdges((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, [axis]);

  // Re-check after every render (menu, cart or filters may have changed the content size)
  useEffect(() => {
    update();
  });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(el);
    if (el.firstElementChild) observer?.observe(el.firstElementChild);
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      observer?.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, [update]);

  const scroll = (direction: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const step = (axis === 'x' ? el.clientWidth : el.clientHeight) * 0.75 * direction;
    el.scrollBy({ [axis === 'x' ? 'left' : 'top']: step, behavior: 'smooth' });
  };

  return { ref, edges, scroll };
}

const SCROLL_BUTTON =
  'flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:bg-slate-900 hover:text-white active:scale-95 disabled:pointer-events-none disabled:opacity-30';

/**
 * On large screens: a panel that scrolls on its own, with Up / Down buttons under it.
 * On phones and tablets the page scrolls normally.
 */
function ScrollPanel({ label, children }: { label: string; children: React.ReactNode }) {
  const { ref, edges, scroll } = useScrollEdges('y');

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div ref={ref} className="min-h-0 flex-1 lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
        <div className="space-y-3 p-0.5">{children}</div>
      </div>

      {(edges.start || edges.end) && (
        <div className="hidden shrink-0 grid-cols-2 gap-2 lg:grid">
          <button
            type="button"
            onClick={() => scroll(-1)}
            disabled={!edges.start}
            aria-label={`Scroll ${label} up`}
            className={SCROLL_BUTTON}
          >
            <ChevronUp className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => scroll(1)}
            disabled={!edges.end}
            aria-label={`Scroll ${label} down`}
            className={SCROLL_BUTTON}
          >
            <ChevronDown className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Up / Down buttons for phones and tablets, where the whole page scrolls. */
function PageScrollButtons({ raised }: { raised: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  const scroll = (direction: 1 | -1) => {
    // Find whatever actually scrolls: a layout wrapper or the window itself
    let el = ref.current?.parentElement ?? null;
    while (el && el !== document.body && el !== document.documentElement) {
      const { overflowY } = window.getComputedStyle(el);
      if (/(auto|scroll)/.test(overflowY) && el.scrollHeight > el.clientHeight) break;
      el = el.parentElement;
    }
    const top = window.innerHeight * 0.7 * direction;
    if (el && el !== document.body && el !== document.documentElement) {
      el.scrollBy({ top, behavior: 'smooth' });
    } else {
      window.scrollBy({ top, behavior: 'smooth' });
    }
  };

  return (
    <div
      ref={ref}
      className={`fixed right-3 z-20 flex flex-col gap-2 lg:hidden ${raised ? 'bottom-24' : 'bottom-4'}`}
    >
      <button type="button" onClick={() => scroll(-1)} aria-label="Scroll up" className={`${SCROLL_BUTTON} w-10`}>
        <ChevronUp className="h-5 w-5" />
      </button>
      <button type="button" onClick={() => scroll(1)} aria-label="Scroll down" className={`${SCROLL_BUTTON} w-10`}>
        <ChevronDown className="h-5 w-5" />
      </button>
    </div>
  );
}

function CategoryBar({
  categories,
  counts,
  selected,
  onSelect,
  onReorder,
  onReset,
}: {
  categories: string[];
  counts: Record<string, number>;
  selected: string;
  onSelect: (category: string) => void;
  onReorder: (next: string[]) => void;
  onReset: () => void;
}) {
  const { ref, edges, scroll } = useScrollEdges('x');
  const [arranging, setArranging] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);

  const move = (category: string, to: number) => {
    const from = categories.indexOf(category);
    if (from < 0 || to < 0 || to >= categories.length || from === to) return;
    const next = [...categories];
    next.splice(from, 1);
    next.splice(to, 0, category);
    onReorder(next);
  };

  const chip = (active: boolean) =>
    `inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold transition ${
      active ? 'bg-slate-900 text-white shadow' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
    }`;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => scroll(-1)}
          disabled={!edges.start}
          aria-label="Scroll categories left"
          className={`${SCROLL_BUTTON} w-9 shrink-0`}
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div
          ref={ref}
          className="min-w-0 flex-1 overflow-x-auto [&::-webkit-scrollbar]:hidden"
          style={{ scrollbarWidth: 'none' }}
        >
          <div className="flex w-max gap-1.5">
            <button type="button" onClick={() => onSelect('ALL')} className={`shrink-0 ${chip(selected === 'ALL')}`}>
              All Menu
              <span className="text-[10px] opacity-60">{counts.ALL || 0}</span>
            </button>

            {categories.map((cat, index) =>
              arranging ? (
                <div
                  key={cat}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/plain', cat);
                    setDragged(cat);
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (dragged) move(dragged, index);
                    setDragged(null);
                  }}
                  onDragEnd={() => setDragged(null)}
                  className={`flex h-10 shrink-0 cursor-grab items-center rounded-xl border-2 border-dashed bg-amber-50 ${
                    dragged === cat ? 'border-amber-600 opacity-50' : 'border-amber-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => move(cat, index - 1)}
                    disabled={index === 0}
                    aria-label={`Move ${cat} left`}
                    className="flex h-full w-9 items-center justify-center text-amber-900 disabled:opacity-25"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="whitespace-nowrap px-1 text-xs font-bold text-slate-900">{cat}</span>
                  <button
                    type="button"
                    onClick={() => move(cat, index + 1)}
                    disabled={index === categories.length - 1}
                    aria-label={`Move ${cat} right`}
                    className="flex h-full w-9 items-center justify-center text-amber-900 disabled:opacity-25"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onSelect(cat)}
                  className={`shrink-0 ${chip(selected === cat)}`}
                >
                  {cat}
                  <span className="text-[10px] opacity-60">{counts[cat] || 0}</span>
                </button>
              )
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => scroll(1)}
          disabled={!edges.end}
          aria-label="Scroll categories right"
          className={`${SCROLL_BUTTON} w-9 shrink-0`}
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={() => setArranging((v) => !v)}
          aria-pressed={arranging}
          className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
            arranging
              ? 'border-amber-500 bg-amber-500 text-slate-950'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          {arranging ? <Check className="h-4 w-4" /> : <ArrowLeftRight className="h-4 w-4" />}
          <span className="hidden sm:inline">{arranging ? 'Done' : 'Arrange'}</span>
        </button>
      </div>

      {arranging && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>Use the arrows (or drag with a mouse) to move a category. Saved on this device.</span>
          <button type="button" onClick={onReset} className="inline-flex items-center gap-1 font-bold text-slate-700 underline">
            <RotateCcw className="h-3 w-3" /> Reset order
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

function PunchOrderContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialTableId = searchParams.get('tableId') || '';

  const searchInputRef = useRef<HTMLInputElement>(null);
  const cartPanelRef = useRef<HTMLDivElement>(null);

  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [markPaidNow, setMarkPaidNow] = useState(false);

  // Waiter / order taker
  const [waiters, setWaiters] = useState<string[]>([]);
  const [waiterName, setWaiterName] = useState('');
  const [addingWaiter, setAddingWaiter] = useState(false);
  const [newWaiter, setNewWaiter] = useState('');

  const [tables, setTables] = useState<ActiveTableInfo[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string>(initialTableId);
  const [activeOrder, setActiveOrder] = useState<ActiveOrderRecord | null>(null);

  const [menuItems, setMenuItems] = useState<MenuEntry[]>(STARTER_MENU);
  const [usingLiveMenu, setUsingLiveMenu] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [categoryOrder, setCategoryOrder] = useState<string[]>([]);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [autoPrintKot, setAutoPrintKot] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [settling, setSettling] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<PayMethod>('cash');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'ok' | 'error'>('ok');
  const [lastPlaced, setLastPlaced] = useState<{ id: string; receipt: string } | null>(null);

  // Charges for counter orders (takeaway / walk-in / delivery)
  const [discountMode, setDiscountMode] = useState<ChargeMode>('amount');
  const [discountValue, setDiscountValue] = useState('');
  const [serviceMode, setServiceMode] = useState<ChargeMode>(DEFAULT_SERVICE_MODE);
  const [serviceValue, setServiceValue] = useState(DEFAULT_SERVICE_VALUE);
  const [deliveryFee, setDeliveryFee] = useState(DEFAULT_DELIVERY_FEE);

  // Charges applied when settling a dine-in table bill
  const [settleDiscountMode, setSettleDiscountMode] = useState<ChargeMode>('amount');
  const [settleDiscountValue, setSettleDiscountValue] = useState('');
  const [settleServiceMode, setSettleServiceMode] = useState<ChargeMode>(DEFAULT_SERVICE_MODE);
  const [settleServiceValue, setSettleServiceValue] = useState(DEFAULT_SERVICE_VALUE);

  const notify = (message: string, tone: 'ok' | 'error' = 'ok') => {
    setStatusMessage(message);
    setStatusTone(tone);
  };

  const isDineIn = orderType === 'dine_in';
  const isDelivery = orderType === 'delivery';

  /* ---------------- data loading (unchanged logic) ---------------- */

  const loadTables = useCallback(async () => {
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

    if (isOnline) {
      const { data, error } = await supabase
        .from('restaurant_tables')
        .select('id, table_number, table_name, floor_area, status, active_order_id')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      if (!error && data && data.length > 0) {
        const pending = await offlineDb.sync_outbox.count();
        if (pending === 0) {
          await offlineDb.restaurant_tables.clear();
          await offlineDb.restaurant_tables.bulkPut(data as ActiveTableInfo[]);
        }
        const cached = await offlineDb.restaurant_tables.toArray();
        const rows = pending > 0 && cached.length > 0 ? cached : (data as ActiveTableInfo[]);
        setTables(rows);
        if (!selectedTableId && !initialTableId && rows.length > 0) {
          setSelectedTableId(rows[0].id);
        }
        return;
      }
    }

    const localTables = await offlineDb.restaurant_tables.toArray();
    if (localTables.length > 0) {
      setTables(localTables);
      if (!selectedTableId && !initialTableId) {
        setSelectedTableId(localTables[0].id);
      }
    }
  }, [initialTableId, selectedTableId]);

  const loadMenu = useCallback(async () => {
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

    if (isOnline) {
      const { data, error } = await supabase
        .from('menu_items')
        .select(`
          id,
          name,
          category,
          description,
          kitchen_station,
          base_price,
          image_url,
          is_deal,
          is_available,
          item_variants (
            id,
            label,
            price,
            sort_order
          )
        `)
        .eq('is_available', true)
        .order('created_at', { ascending: true });

      if (!error && data && data.length > 0) {
        const cachedRows: CachedMenuItem[] = data.map((row: any) => ({
          id: row.id,
          name: row.name,
          category: row.category || 'General',
          kitchen_station: row.kitchen_station || 'main',
          base_price: Number(row.base_price || 0),
          image_url: row.image_url || null,
          is_deal: Boolean(row.is_deal),
          is_available: true,
          description: row.description || null,
          variants: (row.item_variants || []).sort(
            (a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0)
          ),
        }));
        await offlineDb.menu_items.clear();
        await offlineDb.menu_items.bulkPut(cachedRows);
        setMenuItems(mapCachedMenu(cachedRows));
        setUsingLiveMenu(true);
        return;
      }
    }

    const localMenu = await offlineDb.menu_items.toArray();
    if (localMenu.length > 0) {
      setMenuItems(mapCachedMenu(localMenu));
      setUsingLiveMenu(true);
    } else {
      setMenuItems(STARTER_MENU);
      setUsingLiveMenu(false);
    }
  }, []);

  const loadTableOrder = useCallback(async (tableId: string) => {
    if (!tableId) {
      setActiveOrder(null);
      return null;
    }

    const localTable = await offlineDb.restaurant_tables.get(tableId);
    if (localTable?.active_order_id) {
      const localOrd = await offlineDb.local_orders.get(localTable.active_order_id);
      if (localOrd && localOrd.status !== 'closed') {
        const formatted: ActiveOrderRecord = {
          id: localOrd.id,
          receipt_number: localOrd.receipt_number,
          subtotal: localOrd.subtotal,
          discount_amount: localOrd.discount_amount,
          service_charge: localOrd.service_charge,
          tax_amount: localOrd.tax_amount,
          total_amount: localOrd.total_amount,
          payment_status: localOrd.payment_status,
          items: localOrd.items,
        };
        setActiveOrder(formatted);
        return formatted;
      }
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setActiveOrder(null);
      return null;
    }

    const { data: tableRow } = await supabase
      .from('restaurant_tables')
      .select('active_order_id')
      .eq('id', tableId)
      .single();

    if (!tableRow?.active_order_id) {
      setActiveOrder(null);
      return null;
    }

    const { data: orderRow } = await supabase
      .from('orders')
      .select('id, receipt_number, subtotal, discount_amount, service_charge, tax_amount, total_amount, payment_status')
      .eq('id', tableRow.active_order_id)
      .single();

    const { data: itemsRows } = await supabase
      .from('order_items')
      .select('id, item_name, variant_name, quantity, unit_price, line_total, item_notes, kot_status')
      .eq('order_id', tableRow.active_order_id)
      .order('created_at', { ascending: true });

    if (orderRow) {
      const fullOrder: ActiveOrderRecord = {
        ...orderRow,
        items: itemsRows || [],
      };
      setActiveOrder(fullOrder);
      return fullOrder;
    }

    setActiveOrder(null);
    return null;
  }, []);

  useEffect(() => {
    loadTables();
    loadMenu();
  }, [loadTables, loadMenu]);

  useEffect(() => {
    if (initialTableId) {
      setSelectedTableId(initialTableId);
    }
  }, [initialTableId]);

  useEffect(() => {
    if (selectedTableId) {
      loadTableOrder(selectedTableId);
    }
  }, [selectedTableId, loadTableOrder]);

  // Cashier shortcut: press "/" anywhere to jump to the product search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Restore the saved category order
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(CATEGORY_ORDER_KEY) || '[]');
      if (Array.isArray(saved)) setCategoryOrder(saved.filter((c) => typeof c === 'string'));
    } catch {
      // Storage blocked or damaged: keep the menu's own order
    }
  }, []);

  // Restore the waiter list and the last chosen waiter
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(WAITER_LIST_KEY) || '[]');
      const list: string[] = Array.isArray(saved) ? saved.filter((w) => typeof w === 'string' && w.trim()) : [];
      setWaiters(list);
      const last = window.localStorage.getItem(WAITER_LAST_KEY) || '';
      if (last && list.includes(last)) setWaiterName(last);
    } catch {
      // Storage blocked or damaged: the waiter list starts empty
    }
  }, []);

  const saveCategoryOrder = (next: string[]) => {
    setCategoryOrder(next);
    try {
      window.localStorage.setItem(CATEGORY_ORDER_KEY, JSON.stringify(next));
    } catch {
      // Order still applies until the page is reloaded
    }
  };

  /* ---------------- waiter / order taker ---------------- */

  const persistWaiters = (list: string[]) => {
    setWaiters(list);
    try {
      window.localStorage.setItem(WAITER_LIST_KEY, JSON.stringify(list));
    } catch {
      // List still applies until the page is reloaded
    }
  };

  const selectWaiter = (name: string) => {
    setWaiterName(name);
    try {
      window.localStorage.setItem(WAITER_LAST_KEY, name);
    } catch {
      // Selection still applies until the page is reloaded
    }
  };

  const addWaiter = () => {
    const name = newWaiter.trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!name) return;
    const existing = waiters.find((w) => w.toLowerCase() === name.toLowerCase());
    if (!existing) persistWaiters([...waiters, name].sort((a, b) => a.localeCompare(b)));
    selectWaiter(existing || name);
    setNewWaiter('');
    setAddingWaiter(false);
  };

  const removeWaiter = () => {
    if (!waiterName) return;
    if (!window.confirm(`Remove "${waiterName}" from the waiter list on this device?`)) return;
    persistWaiters(waiters.filter((w) => w !== waiterName));
    selectWaiter('');
  };

  /** Name written to orders.punched_by and printed on the KOT / receipt. */
  const staffName = waiterName.trim() || FALLBACK_STAFF_NAME;

  /* ---------------- catalog + cart ---------------- */

  const menuCategories = Array.from(new Set(menuItems.map((m) => m.category)));
  // Saved order first, then any new categories at the end
  const categories = [
    ...categoryOrder.filter((c) => menuCategories.includes(c)),
    ...menuCategories.filter((c) => !categoryOrder.includes(c)),
  ];
  const categoryCounts = menuItems.reduce<Record<string, number>>(
    (acc, item) => {
      acc[item.category] = (acc[item.category] || 0) + 1;
      return acc;
    },
    { ALL: menuItems.length }
  );

  const visibleMenu = menuItems.filter((item) => {
    const matchesCat = selectedCategory === 'ALL' || item.category === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q || item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });
  // Stable sort: "All Menu" follows the arranged category order
  visibleMenu.sort((a, b) => categories.indexOf(a.category) - categories.indexOf(b.category));

  const handleAddToCart = (item: MenuEntry) => {
    const chosenVariantId = selectedVariants[item.id] || item.variants[0]?.id;
    const variant = item.variants.find((v) => v.id === chosenVariantId) || item.variants[0];
    let price = variant ? variant.price : item.base_price;
    let variantLabel = variant ? variant.label : null;
    const isRealVariantUuid =
      variant && !variant.id.startsWith('v-') && !variant.id.endsWith('-default');
    const key = `${item.id}-${variant?.id || 'base'}`;

    let lineKey = key;
    if (variant && /per\s*kg/i.test(variant.label)) {
      const grams = Math.round(Number(window.prompt(`${item.name}: weight in grams?`, '1000')));
      if (!(grams > 0)) return;
      variantLabel = `${grams} g @ Rs. ${price}/kg`;
      price = Math.round((price * grams) / 1000);
      lineKey = `${key}-${grams}`;
    }

    setCart((prev) => {
      const existingIndex = prev.findIndex((c) => c.key === lineKey);
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + 1,
        };
        return updated;
      }
      return [
        ...prev,
        {
          key: lineKey,
          item_ref: item.id,
          menu_item_id: item.id.startsWith('starter-') ? null : item.id,
          variant_id: isRealVariantUuid ? variant.id : null,
          deal_id: item.is_deal && !item.id.startsWith('starter-') ? item.id : null,
          item_name: item.name,
          variant_name: variantLabel,
          kitchen_station: item.kitchen_station,
          quantity: 1,
          unit_price: price,
          modifiers_total: 0,
          item_notes: '',
        },
      ];
    });
  };

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((line) => (line.key === key ? { ...line, quantity: line.quantity + delta } : line))
        .filter((line) => line.quantity > 0)
    );
  };

  const updateCartNote = (key: string, note: string) => {
    setCart((prev) => prev.map((line) => (line.key === key ? { ...line, item_notes: note } : line)));
  };

  const cartSubtotal = cart.reduce((sum, line) => sum + line.unit_price * line.quantity, 0);
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);

  // Counter-order totals (discount first, service charge on the discounted amount, then delivery fee)
  const hasMenuDiscount = (line: { item_name: string; variant_name: string | null; unit_price: number }) =>
    menuItems.some(
      (m) =>
        m.name === line.item_name &&
        m.variants.some(
          (v) =>
            Number(v.original) > v.price &&
            (/per\s*kg/i.test(v.label)
              ? Boolean(line.variant_name?.includes(' g @ '))
              : v.label === line.variant_name && v.price === Number(line.unit_price))
        )
    );

  const cartEligible = cart
    .filter((line) => !hasMenuDiscount(line))
    .reduce((sum, line) => sum + line.unit_price * line.quantity, 0);

  const settleEligible = (activeOrder?.items || [])
    .filter((item) => !hasMenuDiscount(item))
    .reduce((sum, item) => sum + Number(item.line_total), 0);

  const counterDiscount = isDineIn
    ? 0
    : calcCharge(discountMode, discountValue, cartEligible, cartEligible);
  const counterService = isDineIn
    ? 0
    : calcCharge(serviceMode, serviceValue, cartSubtotal - counterDiscount);
  const counterDelivery = isDelivery ? Math.max(0, Math.round(Number(deliveryFee) || 0)) : 0;
  const counterTotal = cartSubtotal - counterDiscount + counterService + counterDelivery;

  // Dine-in settlement totals
  const settleSubtotal = Number(activeOrder?.subtotal || 0);

  const settleDiscount = calcCharge(
    settleDiscountMode,
    settleDiscountValue,
    settleEligible,
    settleEligible
  );
  const settleService = calcCharge(
    settleServiceMode,
    settleServiceValue,
    settleSubtotal - settleDiscount
  );
  const settleTotal = settleSubtotal - settleDiscount + settleService;

  const cartQtyByItem = cart.reduce<Record<string, number>>((acc, line) => {
    acc[line.item_ref] = (acc[line.item_ref] || 0) + line.quantity;
    return acc;
  }, {});

  const openKotWindow = (orderId: string) => {
    window.open(`/print/kot/${orderId}`, '_blank', 'width=380,height=600');
  };

  const openReceiptWindow = (orderId: string) => {
    window.open(`/print/receipt/${orderId}`, '_blank', 'width=420,height=760');
  };

  const printDineInBill = async () => {
    if (!activeOrder) return;
    const win = window.open('', '_blank', 'width=420,height=760');
    const { error } = await supabase
      .from('orders')
      .update({ discount_amount: settleDiscount, service_charge: settleService, total_amount: settleTotal })
      .eq('id', activeOrder.id);
    if (error) {
      win?.close();
      notify(`Could not prepare the bill: ${error.message}`, 'error');
      return;
    }
    if (win) win.location.href = `/print/receipt/${activeOrder.id}`;
  };

  const handleSearchEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && visibleMenu.length > 0) {
      handleAddToCart(visibleMenu[0]);
      setSearchQuery('');
    }
  };

  const resetCounterCharges = () => {
    setDiscountMode('amount');
    setDiscountValue('');
    setServiceMode(DEFAULT_SERVICE_MODE);
    setServiceValue(DEFAULT_SERVICE_VALUE);
    setDeliveryFee(DEFAULT_DELIVERY_FEE);
  };

  const resetSettleCharges = () => {
    setSettleDiscountMode('amount');
    setSettleDiscountValue('');
    setSettleServiceMode(DEFAULT_SERVICE_MODE);
    setSettleServiceValue(DEFAULT_SERVICE_VALUE);
  };

  const handleOrderTypeChange = (next: OrderType) => {
    setOrderType(next);
    // Walk-in customers usually pay straight away; takeaway / delivery usually pay on collection
    setMarkPaidNow(next === 'walk_in');
    if (next !== 'delivery') setDeliveryFee(DEFAULT_DELIVERY_FEE);
  };

  const handleTableChange = (tableId: string) => {
    setSelectedTableId(tableId);
    setCustomerName('');
    setCustomerPhone('');
    resetSettleCharges();
  };

  const scrollToCart = () => {
    cartPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /* ---------------- takeaway / walk-in / delivery order ---------------- */

  const placeCounterOrder = async (name: string, phone: string, address: string) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      notify(
        'Takeaway, walk-in and delivery orders need an internet connection. Use a dine-in table while offline.',
        'error'
      );
      return;
    }

    setSubmitting(true);

    const prefix =
      orderType === 'takeaway'
        ? COUNTER_CONFIG.prefixTakeaway
        : orderType === 'delivery'
        ? COUNTER_CONFIG.prefixDelivery
        : COUNTER_CONFIG.prefixWalkIn;
    const receiptNumber = `${prefix}-${String(Date.now()).slice(-6)}`;
    const customerLabel =
      name ||
      (orderType === 'walk_in'
        ? 'Walk-In Customer'
        : orderType === 'delivery'
        ? 'Delivery Customer'
        : 'Takeaway Customer');

    const dbOrderType =
      orderType === 'takeaway'
        ? COUNTER_CONFIG.orderTypeTakeaway
        : orderType === 'delivery'
        ? COUNTER_CONFIG.orderTypeDelivery
        : COUNTER_CONFIG.orderTypeWalkIn;

    const orderRow = {
      receipt_series: COUNTER_CONFIG.receiptSeries,
      receipt_number: receiptNumber,
      channel: isDelivery ? COUNTER_CONFIG.channelDelivery : COUNTER_CONFIG.channel,
      order_type: dbOrderType,
      customer_name: customerLabel,
      customer_phone: phone || null,
      status: 'open',
      payment_status: markPaidNow ? 'paid' : 'unpaid',
      payment_method: markPaidNow ? paymentMethod : null,
      subtotal: cartSubtotal,
      discount_amount: counterDiscount,
      service_charge: counterService,
      delivery_fee: counterDelivery,
      tax_amount: 0,
      platform_commission: 0,
      total_amount: counterTotal,
      punched_by: staffName,
    };

    const warnings: string[] = [];
    let orderRes = await supabase.from('orders').insert(orderRow).select('id').single();

    if (orderRes.error && /customer_phone/i.test(orderRes.error.message)) {
      const { customer_phone: _omit, ...withoutPhone } = orderRow;
      void _omit;
      orderRes = await supabase.from('orders').insert(withoutPhone).select('id').single();
      if (phone) {
        warnings.push('Phone was not saved because the orders table has no customer_phone column.');
      }
    }

    if (orderRes.error || !orderRes.data) {
      setSubmitting(false);
      notify(`Error placing order: ${orderRes.error?.message ?? 'no order id returned'}`, 'error');
      return;
    }

    const orderId = orderRes.data.id as string;

    const itemRows = cart.map((line) => ({
      order_id: orderId,
      menu_item_id: line.menu_item_id,
      variant_id: line.variant_id,
      deal_id: line.deal_id,
      item_name: line.item_name,
      variant_name: line.variant_name,
      modifiers: [],
      kitchen_station: line.kitchen_station,
      quantity: line.quantity,
      unit_price: line.unit_price,
      modifiers_total: line.modifiers_total,
      line_total: line.unit_price * line.quantity,
      item_notes: line.item_notes || null,
      kot_status: 'queued',
    }));

    let itemsRes = await supabase.from('order_items').insert(itemRows);

    if (itemsRes.error) {
      // Retry without columns that may be calculated by the database
      const slimRows = itemRows.map(({ line_total: _lt, modifiers: _mod, ...rest }) => {
        void _lt;
        void _mod;
        return rest;
      });
      itemsRes = await supabase.from('order_items').insert(slimRows);
    }

    if (itemsRes.error) {
      await supabase.from('orders').delete().eq('id', orderId);
      setSubmitting(false);
      notify(`Error saving order items: ${itemsRes.error.message}`, 'error');
      return;
    }

    if (isDelivery) {
      const addrWarning = await saveDeliveryAddress(orderId, address);
      if (addrWarning) warnings.push(addrWarning);
    }

    setSubmitting(false);
    setCart([]);
    setCustomerName('');
    setCustomerPhone('');
    setDeliveryAddress('');
    resetCounterCharges();
    const warningText = warnings.length ? ` ${warnings.join(' ')}` : '';
    notify(
      `${receiptNumber} placed for the kitchen by ${staffName}${markPaidNow ? ' (marked paid)' : ''}.${warningText}`,
      warnings.length ? 'error' : 'ok'
    );
    setLastPlaced({ id: orderId, receipt: receiptNumber });

    if (autoPrintKot) {
      openKotWindow(orderId);
    }
  };

  /* ---------------- dine-in punch ---------------- */

  const handlePunchOrder = async () => {
    const name = customerName.trim();
    const phone = customerPhone.trim();
    const address = deliveryAddress.trim();

    if (cart.length === 0) {
      notify('Add at least one menu item before placing the order.', 'error');
      return;
    }

    if (REQUIRE_WAITER && !waiterName.trim()) {
      notify('Choose the waiter / staff member who took this order.', 'error');
      return;
    }

    if (isDelivery && !address) {
      notify('Delivery orders need a delivery address (house, street, area).', 'error');
      return;
    }

    if (!isDineIn) {
      await placeCounterOrder(name, phone, address);
      return;
    }

    if (!selectedTableId) {
      notify('Please select a table first.', 'error');
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);

    const payload = cart.map((line) => ({
      menu_item_id: line.menu_item_id,
      variant_id: line.variant_id,
      deal_id: line.deal_id,
      item_name: line.item_name,
      variant_name: line.variant_name,
      modifiers: [],
      kitchen_station: line.kitchen_station,
      quantity: line.quantity,
      unit_price: line.unit_price,
      modifiers_total: line.modifiers_total,
      item_notes: line.item_notes || null,
    }));

    const rpcArgs = {
      p_table_id: selectedTableId,
      p_punched_by: staffName,
      p_items: payload,
    };

    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

    if (isOnline) {
      const { data: punchedOrderId, error } = await supabase.rpc('punch_table_items', rpcArgs);
      setSubmitting(false);

      if (error) {
        notify(`Error punching order: ${error.message}`, 'error');
        return;
      }

      setCart([]);
      const [, updatedOrder] = await Promise.all([loadTables(), loadTableOrder(selectedTableId)]);

      const targetOrderId = punchedOrderId || updatedOrder?.id;

      const warnings: string[] = [];
      if (targetOrderId) {
        const contactWarning = await saveContactToOrder(targetOrderId, name, phone);
        if (contactWarning) warnings.push(contactWarning);
        // Make sure the waiter is stored even if the RPC ignores p_punched_by
        const waiterWarning = await saveWaiterToOrder(targetOrderId, staffName);
        if (waiterWarning) warnings.push(waiterWarning);
      }

      if (warnings.length > 0) {
        notify(`Order punched to table & kitchen. ${warnings.join(' ')}`, 'error');
      } else {
        notify(`Order punched to table & kitchen by ${staffName}. KOT ready!`);
      }

      if (autoPrintKot && targetOrderId) {
        openKotWindow(targetOrderId);
      }
      return;
    }

    // Offline path: save locally to Dexie + queue in sync_outbox
    const tableInfo = tables.find((t) => t.id === selectedTableId);
    const existingLocal = tableInfo?.active_order_id
      ? await offlineDb.local_orders.get(tableInfo.active_order_id)
      : undefined;

    const orderId = existingLocal?.id || createLocalUuid();
    const newLines = cart.map((line) => ({
      id: createLocalUuid(),
      item_name: line.item_name,
      variant_name: line.variant_name,
      kitchen_station: line.kitchen_station,
      quantity: line.quantity,
      unit_price: line.unit_price,
      line_total: line.unit_price * line.quantity,
      item_notes: line.item_notes || null,
      kot_printed: false,
      kot_status: 'queued',
    }));

    const mergedItems = [...(existingLocal?.items || []), ...newLines];
    const nextSubtotal = mergedItems.reduce((s, it) => s + Number(it.line_total || 0), 0);
    const nextTotal = Math.max(
      0,
      nextSubtotal -
        Number(existingLocal?.discount_amount || 0) +
        Number(existingLocal?.service_charge || 0)
    );

    const nowIso = new Date().toISOString();
    const localRecord: LocalOrderRecord = {
      id: orderId,
      receipt_series: 'dine_in',
      receipt_number: existingLocal?.receipt_number || `DIN-OFF-${String(Date.now()).slice(-5)}`,
      channel: 'pos_table',
      order_type: 'dine_in',
      table_id: selectedTableId,
      table_label: tableInfo ? `${tableInfo.table_number} — ${tableInfo.table_name}` : 'Table Order',
      customer_name: name || existingLocal?.customer_name || null,
      status: 'open',
      payment_status: 'unpaid',
      payment_method: null,
      subtotal: nextSubtotal,
      discount_amount: Number(existingLocal?.discount_amount || 0),
      service_charge: Number(existingLocal?.service_charge || 0),
      delivery_fee: 0,
      tax_amount: Number(existingLocal?.tax_amount || 0),
      platform_commission: 0,
      total_amount: nextTotal,
      punched_by: staffName,
      opened_at: existingLocal?.opened_at || nowIso,
      created_at: existingLocal?.created_at || nowIso,
      items: mergedItems,
    };

    await offlineDb.local_orders.put(localRecord);
    await offlineDb.restaurant_tables.update(selectedTableId, {
      status: 'occupied',
      active_order_id: orderId,
    });
    await offlineDb.sync_outbox.add({
      action_type: 'PUNCH_TABLE',
      payload: rpcArgs,
      status: 'pending',
      created_at: nowIso,
    });

    setSubmitting(false);
    setCart([]);
    notify(
      phone
        ? `Saved offline (${staffName}) and will sync automatically when online. Customer phone is only saved when the order is punched online.`
        : `Saved offline (${staffName}) and will sync automatically when online.`
    );
    await loadTables();
    await loadTableOrder(selectedTableId);

    if (autoPrintKot) {
      openKotWindow(orderId);
    }
  };

  /* ---------------- settle bill ---------------- */

  const handleSettleBill = async () => {
    if (!selectedTableId || !activeOrder) return;
    setSettling(true);
    setStatusMessage(null);

    const closeArgs = {
      p_table_id: selectedTableId,
      p_payment_method: paymentMethod,
      p_discount_amount: settleDiscount,
      p_service_charge: settleService,
      p_tax_amount: 0,
    };

    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
    const settledOrderId = activeOrder.id;
    const settledReceipt = activeOrder.receipt_number;

    if (isOnline) {
      const { error } = await supabase.rpc('close_table_order', closeArgs);
      setSettling(false);

      if (error) {
        notify(`Error settling bill: ${error.message}`, 'error');
        return;
      }

      resetSettleCharges();
      setCustomerName('');
      setCustomerPhone('');
      notify(`Bill ${settledReceipt} settled & table freed.`);
      setLastPlaced({ id: settledOrderId, receipt: settledReceipt });
      await Promise.all([loadTables(), loadTableOrder(selectedTableId)]);
      return;
    }

    const existingLocal = await offlineDb.local_orders.get(activeOrder.id);
    if (existingLocal) {
      await offlineDb.local_orders.put({
        ...existingLocal,
        discount_amount: settleDiscount,
        service_charge: settleService,
        total_amount: Math.max(0, Number(existingLocal.subtotal || 0) - settleDiscount + settleService),
        payment_status: 'paid',
        payment_method: paymentMethod,
        status: 'closed',
      });
    }

    await offlineDb.restaurant_tables.update(selectedTableId, {
      status: 'free',
      active_order_id: null,
    });

    await offlineDb.sync_outbox.add({
      action_type: 'CLOSE_TABLE',
      payload: closeArgs,
      status: 'pending',
      created_at: new Date().toISOString(),
    });

    setSettling(false);
    resetSettleCharges();
    setCustomerName('');
    setCustomerPhone('');
    notify(`Bill ${settledReceipt} settled offline & queued for sync.`);
    setLastPlaced({ id: settledOrderId, receipt: settledReceipt });
    await Promise.all([loadTables(), loadTableOrder(selectedTableId)]);
    await flushSyncOutbox();
  };

  const currentTable = tables.find((t) => t.id === selectedTableId);

  const submitLabel = submitting
    ? 'Placing order...'
    : isDineIn
    ? 'Punch Order & Generate KOT'
    : orderType === 'takeaway'
    ? 'Place Takeaway Order'
    : orderType === 'delivery'
    ? 'Place Delivery Order'
    : 'Place Walk-In Order';

  const submitDisabled =
    submitting ||
    cart.length === 0 ||
    (isDineIn && !selectedTableId) ||
    (REQUIRE_WAITER && !waiterName.trim());

  const cartSubtitleBase = isDineIn
    ? currentTable
      ? `${currentTable.table_number} — ${currentTable.table_name}`
      : 'No table selected'
    : orderType === 'takeaway'
    ? 'Takeaway / collection order'
    : orderType === 'delivery'
    ? 'Home delivery order'
    : 'Walk-in counter order';
  const cartSubtitle = waiterName ? `${cartSubtitleBase} · Taken by ${waiterName}` : cartSubtitleBase;

  /* ---------------- render ---------------- */

  return (
    <div className="min-h-full min-w-0 space-y-4 bg-slate-50 p-3 pb-24 sm:p-4 lg:p-6 lg:pb-6">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => router.push('/pos/tables')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Table Floor</span>
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-extrabold text-slate-900">Order Punch &amp; Billing</h1>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  usingLiveMenu ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {usingLiveMenu ? 'Live / Cached Menu' : 'Sample Menu (Add items in Admin)'}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Search or tap a dish photo to add it. Press <kbd className="rounded bg-slate-100 px-1 font-mono">/</kbd> to search.
            </p>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold ${
            statusTone === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <span className="min-w-0 break-words">{statusMessage}</span>
          <button type="button" onClick={() => setStatusMessage(null)} className="shrink-0 underline">
            Dismiss
          </button>
        </div>
      )}

      {lastPlaced && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="text-xs">
            <span className="font-mono font-extrabold text-amber-700">{lastPlaced.receipt}</span>{' '}
            <span className="text-slate-500">is ready to print:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openReceiptWindow(lastPlaced.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print receipt</span>
            </button>
            <button
              type="button"
              onClick={() => openKotWindow(lastPlaced.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
            >
              <ChefHat className="h-3.5 w-3.5" />
              <span>Print KOT</span>
            </button>
            <button
              type="button"
              onClick={() => setLastPlaced(null)}
              className="px-2 py-2 text-xs font-semibold text-slate-500 underline"
            >
              Hide
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* ---------------- LEFT: product catalog ---------------- */}
        <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-4 lg:col-span-7 lg:h-[calc(100dvh-2rem)] lg:self-start xl:col-span-8">
          <div className="shrink-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search product name... (Enter adds the first match)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchEnter}
                className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 pl-10 pr-11 text-sm focus:border-amber-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-200"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <CategoryBar
              categories={categories}
              counts={categoryCounts}
              selected={selectedCategory}
              onSelect={setSelectedCategory}
              onReorder={saveCategoryOrder}
              onReset={() => saveCategoryOrder([])}
            />
          </div>

          <ScrollPanel label="products">
          {visibleMenu.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No product matches &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {visibleMenu.map((item) => {
                const activeVarId = selectedVariants[item.id] || item.variants[0]?.id;
                const currentVar = item.variants.find((v) => v.id === activeVarId) || item.variants[0];
                const inCart = cartQtyByItem[item.id] || 0;

                return (
                  <div
                    key={item.id}
                    className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:shadow-md ${
                      inCart > 0 ? 'border-amber-400 ring-1 ring-amber-300' : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleAddToCart(item)}
                      className="block w-full text-left active:opacity-80"
                    >
                      <div className="relative aspect-[4/3] w-full bg-slate-100">
                        {item.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.image_url}
                            alt={item.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-slate-300">
                            <ImageIcon className="h-8 w-8" />
                          </div>
                        )}

                        {item.is_deal && (
                          <span className="absolute left-2 top-2 inline-flex items-center gap-0.5 rounded-md bg-amber-500 px-1.5 py-0.5 text-[10px] font-black text-slate-950 shadow">
                            <Sparkles className="h-3 w-3" /> Deal
                          </span>
                        )}

                        {inCart > 0 && (
                          <span className="absolute right-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-slate-900 px-2 text-xs font-black text-white shadow">
                            {inCart}
                          </span>
                        )}
                      </div>

                      <div className="px-3 pt-2.5">
                        <h3 className="line-clamp-2 min-h-[2.5rem] break-words text-sm font-bold leading-snug text-slate-900">
                          {item.name}
                        </h3>
                        <p className="truncate text-[11px] text-slate-400">{item.category}</p>
                      </div>
                    </button>

                    <div className="flex flex-1 flex-col justify-end px-3 pb-3">
                      {item.variants.length > 1 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {item.variants.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() =>
                                setSelectedVariants((prev) => ({ ...prev, [item.id]: v.id }))
                              }
                              className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${
                                v.id === currentVar?.id
                                  ? 'border-slate-900 bg-slate-900 text-white'
                                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {v.label}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-slate-900">
                          Rs. {Number(currentVar?.price ?? item.base_price).toLocaleString()}
                          {Number(currentVar?.original) > Number(currentVar?.price) && (
                            <s className="ml-1 text-[11px] font-medium text-slate-400">
                              {Number(currentVar?.original).toLocaleString()}
                            </s>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddToCart(item)}
                          aria-label={`Add ${item.name}`}
                          className="flex h-9 w-9 items-center justify-center rounded-full bg-amber-500 text-slate-950 hover:bg-amber-400 active:scale-95"
                        >
                          <Plus className="h-5 w-5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </ScrollPanel>
        </div>

        {/* ---------------- RIGHT: customer details + cart ---------------- */}
        <div
          ref={cartPanelRef}
          className="flex min-w-0 scroll-mt-20 flex-col lg:sticky lg:top-4 lg:col-span-5 lg:h-[calc(100dvh-2rem)] lg:self-start xl:col-span-4"
        >
          <ScrollPanel label="order panel">
          {/* Order details: type, table, waiter, customer */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1">
              {ORDER_TYPES.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => handleOrderTypeChange(value)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-extrabold transition ${
                    orderType === value
                      ? 'bg-slate-900 text-white shadow'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {isDineIn && (
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">Table</label>
                <select
                  value={selectedTableId}
                  onChange={(e) => handleTableChange(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 focus:border-amber-500 focus:outline-none"
                >
                  <option value="">-- Choose Table --</option>
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.table_number} — {t.table_name} ({t.status.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Waiter / order taker */}
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-slate-600">
                <UserCheck className="h-3.5 w-3.5" />
                Order taken by (waiter)
                {REQUIRE_WAITER && <span className="text-red-500">*</span>}
              </label>

              {addingWaiter ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    autoFocus
                    value={newWaiter}
                    onChange={(e) => setNewWaiter(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addWaiter();
                      }
                      if (e.key === 'Escape') {
                        setAddingWaiter(false);
                        setNewWaiter('');
                      }
                    }}
                    placeholder="Waiter name, e.g. Bilal"
                    maxLength={40}
                    autoComplete="off"
                    className="h-11 min-w-0 flex-1 rounded-xl border border-amber-400 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-200"
                  />
                  <button
                    type="button"
                    onClick={addWaiter}
                    disabled={!newWaiter.trim()}
                    aria-label="Save waiter"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingWaiter(false);
                      setNewWaiter('');
                    }}
                    aria-label="Cancel"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <select
                    value={waiterName}
                    onChange={(e) => selectWaiter(e.target.value)}
                    className={`h-11 min-w-0 flex-1 rounded-xl border bg-white px-3 text-sm font-bold focus:outline-none ${
                      waiterName
                        ? 'border-slate-300 text-slate-900 focus:border-amber-500'
                        : 'border-red-300 text-slate-500 focus:border-amber-500'
                    }`}
                  >
                    <option value="">-- Select waiter --</option>
                    {waiters.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setAddingWaiter(true)}
                    className="inline-flex h-11 shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <Plus className="h-4 w-4" />
                    <span>New</span>
                  </button>
                  {waiterName && (
                    <button
                      type="button"
                      onClick={removeWaiter}
                      aria-label={`Remove ${waiterName} from the list`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}
              {waiters.length === 0 && !addingWaiter && (
                <p className="mt-1 text-[11px] text-slate-400">
                  Tap &ldquo;New&rdquo; to add your waiters once. They are remembered on this device.
                </p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-slate-600">
                  <User className="h-3.5 w-3.5" />
                  Customer name
                  {orderType === 'takeaway' && <span className="text-red-500">*</span>}
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={orderType === 'walk_in' ? 'Walk-in Customer' : 'e.g. Ahmed Ali'}
                  autoComplete="off"
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-slate-600">
                  <Phone className="h-3.5 w-3.5" />
                  Phone number
                  {isDelivery && <span className="text-red-500">*</span>}
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(cleanPhone(e.target.value))}
                  placeholder="03xx xxxxxxx"
                  autoComplete="off"
                  className="h-11 w-full rounded-xl border border-slate-300 px-3 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {isDelivery && (
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold text-slate-600">
                  <MapPin className="h-3.5 w-3.5" />
                  Delivery address <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  rows={2}
                  placeholder="House #, street, area, landmark"
                  className="w-full resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
                />
              </div>
            )}

          </div>

          {/* Cart */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-slate-900">Cart</h2>
                <p className="truncate text-[11px] text-slate-500">{cartSubtitle}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                  {cartCount} {cartCount === 1 ? 'item' : 'items'}
                </span>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Remove all items from the cart?')) setCart([]);
                    }}
                    className="text-[11px] font-bold text-rose-600 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {cart.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Tap a product photo to add it here.
              </p>
            ) : (
              <div className="space-y-2.5">
                {cart.map((line) => (
                  <div
                    key={line.key}
                    className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="break-words text-xs font-bold text-slate-900">
                          {line.item_name}
                          {line.variant_name ? ` (${line.variant_name})` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Rs. {line.unit_price.toLocaleString()} × {line.quantity} ={' '}
                          <strong className="text-slate-800">
                            Rs. {(line.unit_price * line.quantity).toLocaleString()}
                          </strong>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateCartQty(line.key, -1)}
                          aria-label="Decrease quantity"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                        >
                          {line.quantity === 1 ? (
                            <Trash2 className="h-4 w-4 text-rose-600" />
                          ) : (
                            <Minus className="h-4 w-4" />
                          )}
                        </button>
                        <span className="w-6 text-center text-sm font-bold">{line.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(line.key, 1)}
                          aria-label="Increase quantity"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      placeholder="Kitchen note (e.g. kam mirch, extra raita)..."
                      value={line.item_notes}
                      onChange={(e) => updateCartNote(line.key, e.target.value)}
                      className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Charges (counter orders) */}
            {!isDineIn && (
              <div className="space-y-3 rounded-xl border border-slate-200 p-3">
                <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
                  Charges &amp; discount
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                  <ChargeField
                    label="Discount"
                    mode={discountMode}
                    value={discountValue}
                    onModeChange={setDiscountMode}
                    onValueChange={setDiscountValue}
                  />
                  <ChargeField
                    label="Service charge"
                    mode={serviceMode}
                    value={serviceValue}
                    onModeChange={setServiceMode}
                    onValueChange={setServiceValue}
                  />
                </div>
                {isDelivery && (
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                      Delivery fee (Rs.)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={deliveryFee}
                      placeholder="0"
                      onChange={(e) => setDeliveryFee(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-semibold focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            {!isDineIn && (
              <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={markPaidNow}
                    onChange={(e) => setMarkPaidNow(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span>Customer has paid now</span>
                </label>
                {markPaidNow && (
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PayMethod)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold"
                  >
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                )}
              </div>
            )}

            <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={autoPrintKot}
                onChange={(e) => setAutoPrintKot(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <ChefHat className="h-3.5 w-3.5 text-amber-600" />
              <span>Open hard-copy KOT slip automatically</span>
            </label>

            {isDineIn ? (
              <>
                <div className="flex items-center justify-between border-t border-slate-200 pt-3">
                  <span className="text-xs font-bold text-slate-600">Punch Subtotal:</span>
                  <span className="text-lg font-extrabold text-slate-900">{money(cartSubtotal)}</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Discount &amp; service charge for dine-in are applied when you settle the bill.
                </p>
              </>
            ) : (
              <TotalsBox
                subtotal={cartSubtotal}
                discount={counterDiscount}
                service={counterService}
                delivery={counterDelivery}
                total={counterTotal}
                totalLabel="Order total"
              />
            )}

            {REQUIRE_WAITER && !waiterName.trim() && cart.length > 0 && (
              <p className="text-center text-[11px] font-bold text-red-600">
                Select the waiter who took this order to continue.
              </p>
            )}

            <button
              type="button"
              disabled={submitDisabled}
              onClick={handlePunchOrder}
              className="h-12 w-full rounded-xl bg-slate-900 text-sm font-extrabold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {submitLabel}
            </button>
          </div>

          {/* Active table bill & settlement (dine-in only) */}
          {isDineIn && activeOrder && (
            <div className="space-y-3 rounded-2xl border-2 border-amber-300 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div>
                  <span className="font-mono text-xs font-extrabold text-amber-700">
                    {activeOrder.receipt_number}
                  </span>
                  <h3 className="text-sm font-extrabold text-slate-900">Active Table Bill</h3>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openKotWindow(activeOrder.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
                  >
                    <ChefHat className="h-3.5 w-3.5" />
                    <span>Print KOT</span>
                  </button>

                  <button
                    type="button"
                    onClick={printDineInBill}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Print Bill</span>
                  </button>
                </div>
              </div>

              <div className="max-h-44 space-y-1.5 overflow-y-auto text-xs">
                {activeOrder.items.map((it) => (
                  <div key={it.id} className="flex justify-between gap-2 text-slate-700">
                    <span className="min-w-0 break-words">
                      <strong>{it.quantity}×</strong> {it.item_name}
                      {it.variant_name ? ` (${it.variant_name})` : ''}
                    </span>
                    <span className="shrink-0 font-semibold">
                      Rs. {Number(it.line_total).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-3 border-t border-slate-200 pt-3">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                  <ChargeField
                    label="Discount"
                    mode={settleDiscountMode}
                    value={settleDiscountValue}
                    onModeChange={setSettleDiscountMode}
                    onValueChange={setSettleDiscountValue}
                  />
                  <ChargeField
                    label="Service charge"
                    mode={settleServiceMode}
                    value={settleServiceValue}
                    onModeChange={setSettleServiceMode}
                    onValueChange={setSettleServiceValue}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">
                    Payment method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PayMethod)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold"
                  >
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>

                <TotalsBox
                  subtotal={settleSubtotal}
                  discount={settleDiscount}
                  service={settleService}
                  total={settleTotal}
                  totalLabel="Amount due"
                />

                <button
                  type="button"
                  disabled={settling}
                  onClick={handleSettleBill}
                  className="flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{settling ? 'Settling...' : 'Settle & Free Table'}</span>
                </button>
              </div>
            </div>
          )}
          </ScrollPanel>
        </div>
      </div>

      <PageScrollButtons raised={cart.length > 0} />

      {/* Mobile cart bar */}
      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-3 backdrop-blur lg:hidden">
          <button
            type="button"
            onClick={scrollToCart}
            className="flex h-12 w-full items-center justify-between rounded-xl bg-slate-900 px-4 text-sm font-extrabold text-white"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-amber-400" />
              View cart ({cartCount})
            </span>
            <span>{money(isDineIn ? cartSubtotal : counterTotal)}</span>
          </button>
        </div>
      )}
    </div>
  );
}

export default function PunchOrderPage() {
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      flushSyncOutbox().then(() => hydrateLocalCacheFromCloud());
    }
  }, []);

  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading punch screen...</div>}>
      <PunchOrderContent />
    </Suspense>
  );
}