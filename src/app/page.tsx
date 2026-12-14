// FILE: src/app/page.tsx
// Public Home Page (mobile-first, strips KHAASDAAN_META and applies discounts).

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Flame,
  Truck,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  MapPin,
  Clock,
  Star,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import PublicSiteChrome from '@/components/public/PublicSiteChrome';
import { parseMenuDescription, computeDiscountedAmount } from '@/lib/menu-meta';

interface FeaturedDish {
  id: string;
  name: string;
  description: string | null;
  category: string;
  base_price: number;
  image_url: string | null;
  is_deal: boolean;
}

const FOOD_SECTIONS = [
  {
    title: 'Karahi & Handi',
    subtitle: 'Wok-tossed Chicken & Mutton Shinwari Karahi',
    image:
      'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80',
  },
  {
    title: 'Charcoal BBQ & Grill',
    subtitle: 'Creamy Malai Boti, Seekh Kabab & Tikka',
    image:
      'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=800&q=80',
  },
  {
    title: 'Family Dastarkhwan Deals',
    subtitle: 'Complete platters for 4 to 8 guests',
    image:
      'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=800&q=80',
  },
  {
    title: 'Burgers & Fast Food',
    subtitle: 'Crispy Zinger Burgers & Loaded Platters',
    image:
      'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80',
  },
];

const DEFAULT_FOOD_IMG =
  'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=800&q=80';

function swapToFallback(e: React.SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  img.onerror = null;
  img.src = DEFAULT_FOOD_IMG;
}

export default function HomePage() {
  const [featured, setFeatured] = useState<FeaturedDish[]>([]);

  useEffect(() => {
    supabase
      .from('menu_items')
      .select('id, name, description, category, base_price, image_url, is_deal')
      .or('is_available.is.null,is_available.eq.true')
      .order('created_at', { ascending: true })
      .limit(6)
      .then(({ data }) => {
        if (data) setFeatured(data as FeaturedDish[]);
      });
  }, []);

  return (
    <PublicSiteChrome>
      <div className="min-w-0 overflow-x-clip">
        {/* Hero Section with High-Impact Food Visual */}
        <section className="relative overflow-hidden bg-slate-950 text-white">
          <div className="mx-auto grid max-w-7xl min-w-0 items-center gap-8 px-4 py-10 sm:gap-10 sm:px-6 sm:py-14 lg:grid-cols-12 lg:py-20">
            <div className="min-w-0 space-y-5 sm:space-y-6 lg:col-span-6">
              <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] font-bold text-amber-300 sm:px-3.5 sm:text-xs">
                <Flame className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  Best Karahi &amp; Charcoal BBQ Restaurant in Faisalabad
                </span>
              </div>

              <h1 className="break-words text-2xl font-black leading-tight tracking-tight sm:text-5xl">
                Rich Flavors, Crafted Fresh at{' '}
                <span className="text-amber-400">Khaasdaan</span>
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                Experience authentic Pakistani Karahi, smoky live charcoal BBQ, and generous family Dastarkhwan deals in Main Satiana Road, Faisalabad—available for family dine-in, takeaway, and fast doorstep delivery.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/order"
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow-lg transition hover:bg-amber-400 sm:px-6 sm:py-3.5"
                >
                  <span>Order Online Now</span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Link>

                <Link
                  href="/menu"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 text-xs font-bold text-white transition hover:border-amber-400 sm:py-3.5"
                >
                  <span>Browse Full Menu</span>
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 text-xs sm:gap-3 sm:pt-3">
                <div className="min-w-0 rounded-xl border border-white/10 bg-white/5 p-2.5 sm:p-3">
                  <div className="truncate font-black text-amber-400">35–45 Mins</div>
                  <div className="truncate text-[10px] text-slate-400 sm:text-[11px]">
                    Hot Delivery
                  </div>
                </div>
                <div className="min-w-0 rounded-xl border border-white/10 bg-white/5 p-2.5 sm:p-3">
                  <div className="truncate font-black text-emerald-400">100% Fresh</div>
                  <div className="truncate text-[10px] text-slate-400 sm:text-[11px]">
                    Cooked on Order
                  </div>
                </div>
                <div className="min-w-0 rounded-xl border border-white/10 bg-white/5 p-2.5 sm:p-3">
                  <div className="truncate font-black text-sky-400">No Markups</div>
                  <div className="truncate text-[10px] text-slate-400 sm:text-[11px]">
                    Direct Menu Prices
                  </div>
                </div>
              </div>
            </div>

            {/* Right Hero Food Showcase Image */}
            <div className="min-w-0 lg:col-span-6">
              <div className="relative overflow-hidden rounded-2xl border border-slate-800 shadow-2xl sm:rounded-3xl">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=1200&q=85"
                  alt="Khaasdaan Special Chicken Karahi & Charcoal BBQ Faisalabad"
                  onError={swapToFallback}
                  className="h-64 w-full object-cover sm:h-[420px]"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950 via-slate-950/85 to-transparent p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-400">
                        <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400" /> House Signature
                      </span>
                      <h2 className="break-words text-base font-black text-white sm:text-lg">
                        Khaasdaan Special Chicken &amp; Mutton Karahi
                      </h2>
                    </div>
                    <Link
                      href="/order"
                      className="shrink-0 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 sm:px-4"
                    >
                      Order Rs. 1,650+
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Explore Food Categories Section */}
        <section className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6 sm:py-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-700">
                Curated Categories
              </span>
              <h2 className="mt-1 text-xl font-black text-slate-900 sm:text-3xl">
                Explore Our Food Sections
              </h2>
            </div>
            <Link
              href="/menu"
              className="inline-flex shrink-0 items-center gap-1.5 text-xs font-extrabold text-amber-700 hover:underline"
            >
              <span>See All Categories</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
            {FOOD_SECTIONS.map((sec) => (
              <Link
                key={sec.title}
                href="/menu"
                className="group relative h-52 min-w-0 overflow-hidden rounded-2xl border border-stone-200 bg-slate-900 shadow-sm sm:h-64"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={sec.image}
                  alt={`${sec.title} at Khaasdaan Faisalabad`}
                  onError={swapToFallback}
                  className="h-full w-full object-cover opacity-85 transition duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <h3 className="text-base font-black">{sec.title}</h3>
                  <p className="mt-0.5 text-xs text-slate-200">{sec.subtitle}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Featured Dishes from Live Menu */}
        <section className="border-y border-stone-200 bg-white py-10 sm:py-14">
          <div className="mx-auto max-w-7xl space-y-6 px-4 sm:space-y-8 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <span className="text-xs font-extrabold uppercase tracking-wider text-amber-700">
                  Most Ordered in Faisalabad
                </span>
                <h2 className="mt-1 text-xl font-black text-slate-900 sm:text-3xl">
                  Signature Dishes &amp; Deals
                </h2>
              </div>

              <Link
                href="/order"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-slate-800"
              >
                <span>Order Online</span>
                <ArrowRight className="h-3.5 w-3.5 text-amber-400" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
              {featured.map((dish) => {
                const { notes, meta } = parseMenuDescription(dish.description);
                const pricing = computeDiscountedAmount(Number(dish.base_price || 0), meta);
                const hasDiscount = pricing.finalPrice < pricing.originalPrice;

                return (
                  <div
                    key={dish.id}
                    className="flex w-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-stone-200 bg-stone-50 shadow-2xs transition hover:border-amber-400"
                  >
                    <div className="min-w-0">
                      <div className="relative h-44 w-full overflow-hidden bg-stone-200">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={dish.image_url || DEFAULT_FOOD_IMG}
                          alt={`${dish.name} - Khaasdaan Faisalabad`}
                          onError={swapToFallback}
                          className="h-full w-full object-cover"
                        />
                        {dish.is_deal && (
                          <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-black text-slate-950">
                            <Sparkles className="h-3 w-3" /> Deal
                          </span>
                        )}
                        {pricing.badgeText && (
                          <span className="absolute right-3 top-3 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-black text-white shadow">
                            {pricing.badgeText}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1.5 p-4">
                        <span className="block truncate text-[11px] font-bold uppercase tracking-wider text-amber-700">
                          {dish.category}
                        </span>
                        <h3 className="break-words text-base font-extrabold text-slate-900">
                          {dish.name}
                        </h3>
                        <p className="line-clamp-2 break-words text-xs leading-relaxed text-slate-600">
                          {notes || 'Cooked fresh to order with our house spice blend.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-stone-200 bg-white px-4 py-3">
                      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                        <span className="text-sm font-black text-slate-900">
                          From Rs. {pricing.finalPrice.toLocaleString()}
                        </span>
                        {hasDiscount && (
                          <span className="text-xs text-slate-400 line-through">
                            Rs. {pricing.originalPrice.toLocaleString()}
                          </span>
                        )}
                      </div>
                      <Link
                        href="/order"
                        className="shrink-0 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400"
                      >
                        Order Now
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Local Faisalabad SEO & Delivery Coverage Section */}
        <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
          <div className="grid gap-6 rounded-2xl bg-slate-950 p-6 text-white sm:gap-8 sm:rounded-3xl sm:p-8 lg:grid-cols-12 lg:items-center">
            <div className="min-w-0 space-y-3 lg:col-span-7">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-400">
                <MapPin className="h-4 w-4 shrink-0" />
                <span>Faisalabad Dine-In &amp; Home Delivery</span>
              </span>
              <h2 className="text-xl font-black sm:text-3xl">
                Hot Desi Food Delivered Across Faisalabad
              </h2>
              <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
                Looking for the best Chicken Karahi, Mutton Shinwari, or Charcoal BBQ in Faisalabad? Khaasdaan delivers fresh, hygienically packed meals across <strong>D Ground</strong>, <strong>Kohinoor City</strong>, <strong>People&apos;s Colony 1 &amp; 2</strong>, <strong>Satiana Road</strong>, <strong>Madina Town</strong>, and <strong>Canal Road</strong>.
              </p>
            </div>

            <div className="min-w-0 space-y-3 lg:col-span-5">
              <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-xs">
                <Truck className="h-5 w-5 shrink-0 text-emerald-400" />
                <div className="min-w-0">
                  <div className="font-extrabold text-white">Free Delivery Over Rs. 2,500</div>
                  <div className="text-slate-400">Standard delivery Rs. 150 anywhere in city zones</div>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-xs">
                <Clock className="h-5 w-5 shrink-0 text-amber-400" />
                <div className="min-w-0">
                  <div className="font-extrabold text-white">Open Late Till 1:00 AM</div>
                  <div className="text-slate-400">Lunch, dinner &amp; midnight cravings covered daily</div>
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-xs">
                <ShieldCheck className="h-5 w-5 shrink-0 text-sky-400" />
                <div className="min-w-0">
                  <div className="font-extrabold text-white">Cash on Delivery &amp; Self-Pickup</div>
                  <div className="text-slate-400">Instant confirmation straight to our kitchen screen</div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </PublicSiteChrome>
  );
}