// FILE: app/pos/punch/page.tsx
// POS order screen: product photo catalog (left) + customer details & cart (right).
// Replace your existing app/pos/punch/page.tsx with this file.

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
  Phone,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  offlineDb,
  hydrateLocalCacheFromCloud,
  flushSyncOutbox,
  type CachedMenuItem,
  type LocalOrderRecord,
} from '@/lib/offlineDb';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type OrderType = 'dine_in' | 'takeaway' | 'walk_in';

interface MenuVariant {
  id: string;
  label: string;
  price: number;
  sort_order?: number;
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
/* Settings for takeaway / walk-in orders (counter orders)             */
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
  orderTypeTakeaway: 'takeaway',
  orderTypeWalkIn: 'takeaway', // walk-in is stored as takeaway; the name "Walk-in Customer" and WLK- receipt prefix tell them apart
  prefixTakeaway: 'TKW',
  prefixWalkIn: 'WLK',
};

const ORDER_TYPES: { value: OrderType; label: string; icon: React.ElementType }[] = [
  { value: 'dine_in', label: 'Dine-In', icon: UtensilsCrossed },
  { value: 'takeaway', label: 'Takeaway', icon: ShoppingBag },
  { value: 'walk_in', label: 'Walk-In', icon: Store },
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

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function mapCachedMenu(rows: CachedMenuItem[]): MenuEntry[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category || 'General',
    kitchen_station: row.kitchen_station || 'main',
    base_price: Number(row.base_price || 0),
    image_url: row.image_url || null,
    is_deal: Boolean(row.is_deal),
    variants:
      row.variants && row.variants.length > 0
        ? row.variants.map((v) => ({
            id: v.id,
            label: v.label,
            price: Number(v.price),
          }))
        : [
            {
              id: `${row.id}-default`,
              label: 'Standard',
              price: Number(row.base_price || 0),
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

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

function PunchOrderContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialTableId = searchParams.get('tableId') || '';

  const searchInputRef = useRef<HTMLInputElement>(null);
  const cartPanelRef = useRef<HTMLDivElement>(null);

  const [orderType, setOrderType] = useState<OrderType>(initialTableId ? 'dine_in' : 'dine_in');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [markPaidNow, setMarkPaidNow] = useState(false);

  const [tables, setTables] = useState<ActiveTableInfo[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string>(initialTableId);
  const [activeOrder, setActiveOrder] = useState<ActiveOrderRecord | null>(null);

  const [menuItems, setMenuItems] = useState<MenuEntry[]>(STARTER_MENU);
  const [usingLiveMenu, setUsingLiveMenu] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});

  const [cart, setCart] = useState<CartLine[]>([]);
  const [autoPrintKot, setAutoPrintKot] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [settling, setSettling] = useState<boolean>(false);
  const [discountInput, setDiscountInput] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'bank_transfer'>('cash');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'ok' | 'error'>('ok');
  const [lastPlaced, setLastPlaced] = useState<{ id: string; receipt: string } | null>(null);

  const notify = (message: string, tone: 'ok' | 'error' = 'ok') => {
    setStatusMessage(message);
    setStatusTone(tone);
  };

  const isDineIn = orderType === 'dine_in';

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

  /* ---------------- catalog + cart ---------------- */

  const categories = ['ALL', ...Array.from(new Set(menuItems.map((m) => m.category)))];

  const visibleMenu = menuItems.filter((item) => {
    const matchesCat = selectedCategory === 'ALL' || item.category === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q || item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  const handleAddToCart = (item: MenuEntry) => {
    const chosenVariantId = selectedVariants[item.id] || item.variants[0]?.id;
    const variant = item.variants.find((v) => v.id === chosenVariantId) || item.variants[0];
    const price = variant ? variant.price : item.base_price;
    const variantLabel = variant ? variant.label : null;
    const isRealVariantUuid =
      variant && !variant.id.startsWith('v-') && !variant.id.endsWith('-default');
    const key = `${item.id}-${variant?.id || 'base'}`;

    setCart((prev) => {
      const existingIndex = prev.findIndex((c) => c.key === key);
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
          key,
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

  const cartQtyByItem = cart.reduce<Record<string, number>>((acc, line) => {
    acc[line.item_ref] = (acc[line.item_ref] || 0) + line.quantity;
    return acc;
  }, {});

  const openKotWindow = (orderId: string) => {
    window.open(`/print/kot/${orderId}`, '_blank', 'width=380,height=600');
  };

  const handleSearchEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && visibleMenu.length > 0) {
      handleAddToCart(visibleMenu[0]);
      setSearchQuery('');
    }
  };

  const handleOrderTypeChange = (next: OrderType) => {
    setOrderType(next);
    // Walk-in customers usually pay straight away; takeaway usually pays on collection
    setMarkPaidNow(next === 'walk_in');
  };

  const handleTableChange = (tableId: string) => {
    setSelectedTableId(tableId);
    setCustomerName('');
    setCustomerPhone('');
  };

  const scrollToCart = () => {
    cartPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /* ---------------- takeaway / walk-in order ---------------- */

  const placeCounterOrder = async (name: string, phone: string) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      notify(
        'Takeaway and walk-in orders need an internet connection. Use a dine-in table while offline.',
        'error'
      );
      return;
    }

    setSubmitting(true);

    const isTakeaway = orderType === 'takeaway';
    const prefix = isTakeaway ? COUNTER_CONFIG.prefixTakeaway : COUNTER_CONFIG.prefixWalkIn;
    const receiptNumber = `${prefix}-${String(Date.now()).slice(-6)}`;
    const customerLabel = name || (isTakeaway ? null : 'Walk-in Customer');

    const orderRow = {
      receipt_series: COUNTER_CONFIG.receiptSeries,
      receipt_number: receiptNumber,
      channel: COUNTER_CONFIG.channel,
      order_type: isTakeaway ? COUNTER_CONFIG.orderTypeTakeaway : COUNTER_CONFIG.orderTypeWalkIn,
      customer_name: customerLabel,
      customer_phone: phone || null,
      status: 'open',
      payment_status: markPaidNow ? 'paid' : 'unpaid',
      payment_method: markPaidNow ? paymentMethod : null,
      subtotal: cartSubtotal,
      discount_amount: 0,
      service_charge: 0,
      delivery_fee: 0,
      tax_amount: 0,
      platform_commission: 0,
      total_amount: cartSubtotal,
      punched_by: 'Counter Staff',
    };

    let phoneWarning = '';
    let orderRes = await supabase.from('orders').insert(orderRow).select('id').single();

    if (orderRes.error && /customer_phone/i.test(orderRes.error.message)) {
      const { customer_phone: _omit, ...withoutPhone } = orderRow;
      void _omit;
      orderRes = await supabase.from('orders').insert(withoutPhone).select('id').single();
      if (phone) {
        phoneWarning = ' Phone was not saved because the orders table has no customer_phone column.';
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

    setSubmitting(false);
    setCart([]);
    setCustomerName('');
    setCustomerPhone('');
    notify(
      `${receiptNumber} placed for the kitchen${markPaidNow ? ' (marked paid)' : ''}.${phoneWarning}`,
      phoneWarning ? 'error' : 'ok'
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

    if (cart.length === 0) {
      notify('Add at least one menu item before placing the order.', 'error');
      return;
    }

    if (orderType === 'takeaway' && !name && !phone) {
      notify('Takeaway orders need a customer name or phone number so you can call when ready.', 'error');
      return;
    }

    if (!isDineIn) {
      await placeCounterOrder(name, phone);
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
      p_punched_by: 'Counter Staff',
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

      let contactWarning: string | null = null;
      if (targetOrderId) {
        contactWarning = await saveContactToOrder(targetOrderId, name, phone);
      }

      if (contactWarning) {
        notify(`Order punched to table & kitchen. ${contactWarning}`, 'error');
      } else {
        notify('Order punched to table & kitchen KOT ready!');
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
    const nextTotal = Math.max(0, nextSubtotal - Number(existingLocal?.discount_amount || 0));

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
      punched_by: 'Counter Staff (Offline)',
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
        ? 'Saved offline and will sync automatically when online. Customer phone is only saved when the order is punched online.'
        : 'Saved offline and will sync automatically when online.'
    );
    await loadTables();
    await loadTableOrder(selectedTableId);

    if (autoPrintKot) {
      openKotWindow(orderId);
    }
  };

  /* ---------------- settle bill (unchanged logic) ---------------- */

  const handleSettleBill = async () => {
    if (!selectedTableId || !activeOrder) return;
    setSettling(true);
    setStatusMessage(null);

    const closeArgs = {
      p_table_id: selectedTableId,
      p_payment_method: paymentMethod,
      p_discount_amount: Number(discountInput || 0),
      p_service_charge: 0,
      p_tax_amount: 0,
    };

    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

    if (isOnline) {
      const { error } = await supabase.rpc('close_table_order', closeArgs);
      setSettling(false);

      if (error) {
        notify(`Error settling bill: ${error.message}`, 'error');
        return;
      }

      setDiscountInput(0);
      setCustomerName('');
      setCustomerPhone('');
      notify(`Bill ${activeOrder.receipt_number} settled & table freed.`);
      await Promise.all([loadTables(), loadTableOrder(selectedTableId)]);
      return;
    }

    const existingLocal = await offlineDb.local_orders.get(activeOrder.id);
    if (existingLocal) {
      const disc = Number(discountInput || 0);
      await offlineDb.local_orders.put({
        ...existingLocal,
        discount_amount: disc,
        total_amount: Math.max(0, Number(existingLocal.subtotal || 0) - disc),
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
    setDiscountInput(0);
    setCustomerName('');
    setCustomerPhone('');
    notify(`Bill ${activeOrder.receipt_number} settled offline & queued for sync.`);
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
    : 'Place Walk-In Order';

  const submitDisabled =
    submitting || cart.length === 0 || (isDineIn && !selectedTableId);

  /* ---------------- render ---------------- */

  return (
    <div className="min-w-0 space-y-4 p-3 pb-24 sm:p-4 lg:p-6 lg:pb-6">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-4">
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
            <span className="text-slate-500">is with the kitchen. Print slips:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                window.open(`/print/online/${lastPlaced.id}`, '_blank', 'width=380,height=700')
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print bill (customer + accounts)</span>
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
        <div className="min-w-0 space-y-3 lg:col-span-7 xl:col-span-8">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs sm:p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="search"
                placeholder="Search product name... (Enter adds the first match)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchEnter}
                className="h-11 w-full rounded-xl border border-slate-300 pl-10 pr-3 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div
              className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [&::-webkit-scrollbar]:hidden"
              style={{ scrollbarWidth: 'none' }}
            >
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xs font-bold transition ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat === 'ALL' ? 'All Menu' : cat}
                </button>
              ))}
            </div>
          </div>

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
                    className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white shadow-2xs transition hover:shadow-md ${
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
        </div>

        {/* ---------------- RIGHT: customer details + cart ---------------- */}
        <div
          ref={cartPanelRef}
          className="min-w-0 space-y-4 scroll-mt-20 lg:col-span-5 lg:sticky lg:top-4 lg:self-start xl:col-span-4"
        >
          {/* Order details: type, table, customer */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {ORDER_TYPES.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => handleOrderTypeChange(value)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-extrabold transition ${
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

            {orderType === 'takeaway' && (
              <p className="text-[11px] text-slate-500">
                Name or phone is required so the customer can be called when the order is ready.
              </p>
            )}
          </div>

          {/* Cart */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-slate-900">Cart</h2>
                <p className="truncate text-[11px] text-slate-500">
                  {isDineIn
                    ? currentTable
                      ? `${currentTable.table_number} — ${currentTable.table_name}`
                      : 'No table selected'
                    : orderType === 'takeaway'
                    ? 'Takeaway / collection order'
                    : 'Walk-in counter order'}
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                {cartCount} items
              </span>
            </div>

            {cart.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Tap a product photo to add it here.
              </p>
            ) : (
              <div className="max-h-[40vh] space-y-2.5 overflow-y-auto pr-1">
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
                    onChange={(e) => setPaymentMethod(e.target.value as 'cash' | 'card' | 'bank_transfer')}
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

            <div className="flex items-center justify-between border-t border-slate-200 pt-3">
              <span className="text-xs font-bold text-slate-600">
                {isDineIn ? 'Punch Subtotal:' : 'Order Total:'}
              </span>
              <span className="text-lg font-extrabold text-slate-900">
                Rs. {cartSubtotal.toLocaleString()}
              </span>
            </div>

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
            <div className="space-y-3 rounded-2xl border-2 border-amber-300 bg-white p-4 shadow-2xs">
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
                    onClick={() =>
                      window.open(`/print/dine-in/${activeOrder.id}`, '_blank', 'width=380,height=650')
                    }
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

              <div className="space-y-2 border-t border-slate-200 pt-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Current Bill Total:</span>
                  <span className="text-sm font-extrabold text-slate-900">
                    Rs. {Number(activeOrder.total_amount).toLocaleString()}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Discount (Rs.)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={discountInput}
                      onChange={(e) => setDiscountInput(Number(e.target.value))}
                      className="mt-0.5 h-10 w-full rounded-lg border border-slate-300 px-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Payment Method
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) =>
                        setPaymentMethod(e.target.value as 'cash' | 'card' | 'bank_transfer')
                      }
                      className="mt-0.5 h-10 w-full rounded-lg border border-slate-300 px-2 text-xs font-semibold"
                    >
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                      <option value="bank_transfer">Bank Transfer</option>
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={settling}
                  onClick={handleSettleBill}
                  className="mt-2 flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-sm font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{settling ? 'Settling...' : 'Settle & Free Table'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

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
            <span>Rs. {cartSubtotal.toLocaleString()}</span>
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