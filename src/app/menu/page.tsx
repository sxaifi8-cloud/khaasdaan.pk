// FILE: src/app/menu/page.tsx
// Public menu page (mobile-first). Uses shared parseMenuDescription from @/lib/menu-meta.

'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  X,
  Plus,
  Flame,
  Clock,
  Bike,
  ShoppingBag,
  Check,
  AlertTriangle,
  UtensilsCrossed,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import PublicSiteChrome from '@/components/public/PublicSiteChrome';
import { parseMenuDescription, computeDiscountedAmount } from '@/lib/menu-meta';

/* ---------- Types ---------- */

interface Variant {
  id: string;
  label: string;
  price: number;
  sort_order?: number;
}

interface RawDish {
  id: string;
  name: string;
  description?: string | null;
  category: string | null;
  base_price: number;
  image_url: string | null;
  is_deal: boolean | null;
  item_variants?: Variant[] | null;
}

interface SideView {
  name: string;
  qty: number;
  note: string;
}

interface Dish {
  id: string;
  name: string;
  category: string;
  image: string;
  isDeal: boolean;
  text: string;
  variants: Variant[];
  sides: SideView[];
  originalPrice: number;
  finalPrice: number;
  fromPrice: number;
  hasVariants: boolean;
  discountLabel: string | null;
}

/* ---------- Constants ---------- */

const CATEGORY_BANNERS: Record<string, string> = {
  'Karahi & Handi':
    'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=80',
  'BBQ & Grill':
    'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=900&q=80',
  'Fast Food':
    'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80',
  Deals:
    'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=900&q=80',
};

const DEFAULT_DISH_IMAGE =
  'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80';

const FALLBACK_TEXT = 'Cooked fresh to order with our house spice blend.';

/* ---------- Helpers ---------- */

const num = (v: unknown, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const rs = (n: number) => `Rs. ${Math.round(n).toLocaleString()}`;

function readSides(meta: Record<string, unknown>): SideView[] {
  const raw = meta.sides ?? meta.accompaniments;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry): SideView => {
      if (typeof entry === 'string') return { name: entry, qty: 1, note: 'Included' };
      const o = (entry || {}) as Record<string, unknown>;
      const name = String(o.name ?? o.label ?? '').trim();
      const qty = Math.max(1, num(o.qty ?? o.quantity, 1));
      const price = num(o.extraPrice ?? o.price, 0);
      const paid = o.mode === 'paid' || o.included === false || o.isPaid === true || price > 0;
      const note = paid ? (price > 0 ? `+${rs(price)}` : 'Add-on') : 'Included';
      return { name, qty, note };
    })
    .filter((s) => s.name);
}

function toDish(raw: RawDish): Dish {
  const { notes, meta } = parseMenuDescription(raw.description);
  const category = raw.category || 'Specials';
  const variants = [...(raw.item_variants || [])].sort(
    (a, b) => (a.sort_order || 0) - (b.sort_order || 0)
  );

  const pricing = computeDiscountedAmount(num(raw.base_price), meta);
  const variantPrices = variants.map((v) => num(v.price)).filter((p) => p > 0);
  const hasVariants = variantPrices.length > 0;

  return {
    id: raw.id,
    name: raw.name,
    category,
    image: raw.image_url || CATEGORY_BANNERS[category] || DEFAULT_DISH_IMAGE,
    isDeal: !!raw.is_deal,
    text: notes,
    variants,
    sides: readSides(meta as Record<string, unknown>),
    originalPrice: pricing.originalPrice,
    finalPrice: pricing.finalPrice,
    fromPrice: hasVariants ? Math.min(...variantPrices) : pricing.finalPrice,
    hasVariants,
    discountLabel: pricing.badgeText,
  };
}

function swapToFallback(e: React.SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  img.onerror = null;
  img.src = DEFAULT_DISH_IMAGE;
}

/* ---------- Page ---------- */

export default function PublicMenuPage() {
  const [items, setItems] = useState<RawDish[]>([]);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<Dish | null>(null);

  const loadMenu = useCallback(async () => {
    setErrorMsg(null);

    const withVariants = await supabase
      .from('menu_items')
      .select(
        `id, name, description, category, base_price, image_url, is_deal,
         item_variants ( id, label, price, sort_order )`
      )
      .or('is_available.is.null,is_available.eq.true')
      .order('created_at', { ascending: true });

    if (!withVariants.error && withVariants.data) {
      setItems(withVariants.data as unknown as RawDish[]);
      setLoading(false);
      return;
    }

    const plain = await supabase
      .from('menu_items')
      .select('id, name, description, category, base_price, image_url, is_deal')
      .or('is_available.is.null,is_available.eq.true')
      .order('created_at', { ascending: true });

    if (plain.error) {
      setErrorMsg(plain.error.message);
      setItems([]);
    } else {
      setItems((plain.data || []) as unknown as RawDish[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadMenu();
    const onFocus = () => loadMenu();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadMenu]);

  useEffect(() => {
    if (!selected) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [selected]);

  const dishes = useMemo(() => items.map(toDish), [items]);

  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(dishes.map((d) => d.category)))],
    [dishes]
  );

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = dishes.filter((d) => {
      const matchCat = activeCategory === 'ALL' || d.category === activeCategory;
      const matchSearch =
        !q ||
        d.name.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.text.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
    return filtered.reduce<Record<string, Dish[]>>((acc, d) => {
      (acc[d.category] ||= []).push(d);
      return acc;
    }, {});
  }, [dishes, search, activeCategory]);

  const sections = Object.entries(grouped);

  return (
    <PublicSiteChrome>
      <div className="min-h-screen overflow-x-clip bg-stone-50 pb-24 md:pb-10">
        {/* Intro */}
        <section className="bg-slate-950 text-white">
          <div className="mx-auto max-w-6xl px-4 pb-6 pt-8 sm:px-6 sm:pb-8 sm:pt-12">
            <div className="flex items-center gap-2 text-amber-300">
              <UtensilsCrossed className="h-4 w-4 shrink-0" />
              <span className="text-sm font-semibold">Khaasdaan, Faisalabad</span>
            </div>
            <h1 className="mt-2 max-w-2xl text-2xl font-black leading-tight tracking-tight sm:text-4xl">
              Karahi, charcoal BBQ and family deals
            </h1>
            <p className="mt-2 max-w-xl text-sm text-slate-300">
              Tap any dish to see portions, prices and what comes with it.
            </p>

            <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-slate-200">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5">
                <Bike className="h-3.5 w-3.5 text-amber-300" /> Delivery
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5">
                <ShoppingBag className="h-3.5 w-3.5 text-amber-300" /> Takeaway
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5">
                <Clock className="h-3.5 w-3.5 text-amber-300" /> Cooked fresh to order
              </span>
            </div>

            <div className="relative mt-5 max-w-xl">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                inputMode="search"
                placeholder="Search karahi, malai boti, deals"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-12 w-full rounded-xl border border-slate-700 bg-slate-900 pl-11 pr-10 text-base text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Sticky category chips (sticks directly under the 64px header) */}
        <div className="sticky top-16 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div
              className="-mx-4 flex gap-2 overflow-x-auto px-4 py-3 sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
              style={{ scrollbarWidth: 'none' }}
            >
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold transition ${
                    activeCategory === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-stone-100 text-slate-700 hover:bg-stone-200'
                  }`}
                >
                  {cat === 'ALL' ? 'All' : cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Menu */}
        <main className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <p className="font-bold">We couldn&apos;t load the menu</p>
                <p className="mt-0.5 break-words">{errorMsg}</p>
              </div>
            </div>
          )}

          {loading ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex h-32 animate-pulse gap-3 rounded-2xl bg-white p-3">
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-2/3 rounded bg-stone-200" />
                    <div className="h-3 w-full rounded bg-stone-100" />
                    <div className="h-3 w-1/2 rounded bg-stone-100" />
                  </div>
                  <div className="h-full w-28 rounded-xl bg-stone-200" />
                </div>
              ))}
            </div>
          ) : sections.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center">
              <p className="text-sm text-slate-600">
                {search
                  ? `No dishes match "${search}". Try a different word or clear the search.`
                  : 'No dishes on the menu yet. Add dishes from the admin menu page.'}
              </p>
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="mt-4 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950"
                >
                  Clear search
                </button>
              )}
            </div>
          ) : (
            sections.map(([categoryName, list]) => (
              <section key={categoryName}>
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <h2 className="flex min-w-0 items-center gap-2 text-lg font-black text-slate-900 sm:text-xl">
                    <Flame className="h-5 w-5 shrink-0 text-amber-600" />
                    <span className="truncate">{categoryName}</span>
                  </h2>
                  <span className="shrink-0 text-xs font-semibold text-slate-400">
                    {list.length} {list.length === 1 ? 'dish' : 'dishes'}
                  </span>
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  {list.map((dish) => (
                    <DishCard key={dish.id} dish={dish} onOpen={() => setSelected(dish)} />
                  ))}
                </div>
              </section>
            ))
          )}
        </main>

        {/* Mobile order bar */}
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 p-3 backdrop-blur md:hidden">
          <Link
            href="/order"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-base font-black text-slate-950"
          >
            <ShoppingBag className="h-5 w-5" />
            Order online
          </Link>
        </div>

        {selected && <DishSheet dish={selected} onClose={() => setSelected(null)} />}
      </div>
    </PublicSiteChrome>
  );
}

/* ---------- Dish card ---------- */

function DishCard({ dish, onOpen }: { dish: Dish; onOpen: () => void }) {
  const showStrike = !dish.hasVariants && dish.finalPrice < dish.originalPrice;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full min-w-0 items-stretch gap-3 overflow-hidden rounded-2xl border border-stone-200 bg-white p-3 text-left transition active:scale-[0.99] hover:border-amber-400 hover:shadow-md"
    >
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="break-words text-base font-extrabold leading-snug text-slate-900">
          {dish.name}
        </h3>
        <p className="mt-1 line-clamp-2 break-words text-sm leading-snug text-slate-500">
          {dish.text || FALLBACK_TEXT}
        </p>

        <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-2">
          <span className="text-base font-black text-slate-900">
            {dish.hasVariants ? `From ${rs(dish.fromPrice)}` : rs(dish.finalPrice)}
          </span>
          {showStrike && (
            <span className="text-sm text-slate-400 line-through">{rs(dish.originalPrice)}</span>
          )}
          {dish.discountLabel && (
            <span className="rounded-md bg-green-100 px-1.5 py-0.5 text-xs font-bold text-green-700">
              {dish.discountLabel}
            </span>
          )}
        </div>
      </div>

      <div className="relative h-28 w-28 shrink-0 sm:h-32 sm:w-32">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={dish.image}
          alt={`${dish.name} at Khaasdaan Faisalabad`}
          loading="lazy"
          onError={swapToFallback}
          className="h-full w-full rounded-xl bg-stone-100 object-cover"
        />
        {dish.isDeal && (
          <span className="absolute left-1.5 top-1.5 rounded-md bg-amber-500 px-1.5 py-0.5 text-[11px] font-black text-slate-950 shadow">
            Deal
          </span>
        )}
        <span
          aria-hidden
          className="absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-900 shadow-md ring-1 ring-stone-200"
        >
          <Plus className="h-5 w-5" />
        </span>
      </div>
    </button>
  );
}

/* ---------- Dish detail sheet ---------- */

function DishSheet({ dish, onClose }: { dish: Dish; onClose: () => void }) {
  const showStrike = !dish.hasVariants && dish.finalPrice < dish.originalPrice;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center md:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={dish.name}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white md:max-w-lg md:rounded-3xl"
      >
        <div className="relative shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={dish.image}
            alt={dish.name}
            onError={swapToFallback}
            className="h-52 w-full bg-stone-100 object-cover sm:h-64"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-900 shadow-md"
          >
            <X className="h-5 w-5" />
          </button>
          {dish.isDeal && (
            <span className="absolute left-3 top-3 rounded-md bg-amber-500 px-2 py-1 text-xs font-black text-slate-950 shadow">
              Special deal
            </span>
          )}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          <div>
            <p className="text-xs font-semibold text-amber-700">{dish.category}</p>
            <h2 className="mt-0.5 break-words text-xl font-black text-slate-900">{dish.name}</h2>
            <p className="mt-2 break-words text-sm leading-relaxed text-slate-600">
              {dish.text || FALLBACK_TEXT}
            </p>
          </div>

          {dish.variants.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-extrabold text-slate-900">Portion sizes</h3>
              <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
                {dish.variants.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0 break-words text-sm font-semibold text-slate-800">
                      {v.label}
                    </span>
                    <span className="shrink-0 text-sm font-black text-slate-900">
                      {rs(num(v.price))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {dish.sides.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-extrabold text-slate-900">Comes with</h3>
              <ul className="space-y-2">
                {dish.sides.map((s) => (
                  <li key={s.name} className="flex items-center gap-2 text-sm text-slate-700">
                    <Check className="h-4 w-4 shrink-0 text-green-600" />
                    <span className="min-w-0 flex-1 break-words">
                      {s.qty > 1 ? `${s.qty} x ` : ''}
                      {s.name}
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-slate-400">{s.note}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-stone-200 bg-white p-4">
          <div className="flex items-center gap-3">
            <div className="min-w-0">
              <p className="text-lg font-black leading-tight text-slate-900">
                {dish.hasVariants ? `From ${rs(dish.fromPrice)}` : rs(dish.finalPrice)}
              </p>
              <p className="flex items-center gap-2 text-xs">
                {showStrike && (
                  <span className="text-slate-400 line-through">{rs(dish.originalPrice)}</span>
                )}
                {dish.discountLabel && (
                  <span className="font-bold text-green-700">{dish.discountLabel}</span>
                )}
              </p>
            </div>
            <Link
              href="/order"
              className="ml-auto flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-base font-black text-slate-950 sm:flex-none"
            >
              <ShoppingBag className="h-5 w-5" />
              Order this dish
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}