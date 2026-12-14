// FILE: src/components/public/PublicSiteChrome.tsx
// Public website header + footer wrapper for Khaasdaan.

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShoppingBag, Phone, MapPin, Clock, Menu, X } from 'lucide-react';

const PUBLIC_LINKS = [
  { label: 'Home', href: '/' },
  { label: 'Menu', href: '/menu' },
  { label: 'Order Online', href: '/order' },
  { label: 'About Us', href: '/about' },
  { label: 'Contact', href: '/contact' },
];

// Put your logo in public/logo.png, then change this to '/logo.png'.
// While it is null no image is requested, so there is no 404 in the console.
const LOGO_SRC: string | null = null;

export function PublicSiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Close the mobile menu after navigating
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  return (
    <div className="flex min-h-screen min-w-0 flex-col overflow-x-clip bg-stone-50 text-slate-900">
      {/* Announcement bar */}
      <div className="bg-amber-500 px-3 py-2 text-center text-xs font-extrabold leading-snug text-slate-950 sm:px-4">
        <span className="hidden sm:inline">
          Authentic Desi Karahi, Charcoal BBQ &amp; Family Dastarkhwan &bull;{' '}
        </span>
        Free delivery in Faisalabad on orders above Rs. 2,500
      </div>

      {/* Sticky header (64px tall: the menu page's category bar sticks just below it) */}
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/95 text-white backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            {LOGO_SRC ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={LOGO_SRC}
                alt="Khaasdaan Faisalabad logo"
                className="h-9 w-9 shrink-0 rounded-xl bg-amber-500 object-contain p-1 sm:h-10 sm:w-10"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-base font-black text-slate-950 shadow sm:h-10 sm:w-10 sm:text-lg">
                K
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate text-sm font-black tracking-wider text-white sm:text-base">
                KHAASDAAN
              </div>
              <div className="truncate text-[10px] font-medium text-amber-300 sm:text-[11px]">
                www.khaasdaan.pk
              </div>
            </div>
          </Link>

          {/* Desktop navigation */}
          <nav aria-label="Primary" className="hidden items-center gap-6 md:flex lg:gap-7">
            {PUBLIC_LINKS.map((link) => {
              const active = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  className={`whitespace-nowrap text-xs font-extrabold uppercase tracking-wider transition ${
                    active ? 'text-amber-400' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {/* Desktop buttons */}
          <div className="hidden items-center gap-2.5 md:flex">
            <a
              href="tel:+923017952334"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-white"
            >
              <Phone className="h-3.5 w-3.5 text-amber-400" />
              <span>Call to Order</span>
            </a>
            <Link
              href="/order"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow transition hover:bg-amber-400"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>Order Online</span>
            </Link>
          </div>

          {/* Mobile buttons */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 md:hidden">
            <Link
              href="/order"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400 sm:px-3.5 sm:text-sm"
            >
              <ShoppingBag className="h-4 w-4 shrink-0" />
              <span>Order</span>
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-200 transition hover:border-slate-700"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile drawer */}
        {mobileMenuOpen && (
          <div className="max-h-[calc(100dvh-4rem)] space-y-1 overflow-y-auto border-t border-slate-800 bg-slate-950 px-4 py-3 md:hidden">
            {PUBLIC_LINKS.map((link) => {
              const active = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`block rounded-lg px-3 py-3 text-sm font-extrabold transition ${
                    active
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-200 hover:bg-slate-900'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
            <a
              href="tel:+923017952334"
              className="mt-2 flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-3 text-sm font-bold text-slate-200 transition hover:border-amber-400 hover:text-white"
            >
              <Phone className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Call to order: 0301 7952334</span>
            </a>
          </div>
        )}
      </header>

      {/* Page body */}
      <main className="min-w-0 flex-1">{children}</main>

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-slate-950 text-slate-300">
        <div className="mx-auto grid max-w-7xl min-w-0 gap-8 px-4 py-10 sm:grid-cols-2 sm:px-6 md:grid-cols-4">
          <div className="min-w-0 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500 font-black text-slate-950">
                K
              </div>
              <span className="truncate text-base font-black tracking-wider text-white">
                KHAASDAAN
              </span>
            </div>
            <p className="text-sm leading-relaxed text-slate-400">
              Authentic Pakistani Karahi, charcoal-grilled BBQ, and traditional Dastarkhwan
              platters crafted fresh to order in Faisalabad.
            </p>
          </div>

          <div className="min-w-0 space-y-2.5">
            <h3 className="text-sm font-extrabold text-white">Quick links</h3>
            <ul className="space-y-2 text-sm">
              {PUBLIC_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="inline-block py-0.5 transition hover:text-amber-400">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="min-w-0 space-y-2.5">
            <h3 className="text-sm font-extrabold text-white">Delivery areas in Faisalabad</h3>
            <p className="text-sm leading-relaxed text-slate-400">
              D Ground, Kohinoor City, People&apos;s Colony 1 &amp; 2, Satiana Road, Madina Town,
              Canal Road &amp; Susan Road.
            </p>
          </div>

          <div className="min-w-0 space-y-2.5">
            <h3 className="text-sm font-extrabold text-white">Visit &amp; hours</h3>
            <div className="space-y-2.5 text-sm text-slate-400">
              <p className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span className="min-w-0">
                  Main Satiana Road, Near McDonalds, 1122 Office, Faisalabad, Pakistan
                </span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="h-4 w-4 shrink-0 text-amber-400" />
                <span>Daily: 12:00 PM to 1:00 AM</span>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="h-4 w-4 shrink-0 text-amber-400" />
                <a href="tel:+923017952334" className="transition hover:text-amber-400">
                  +92 301 7952334
                </a>
              </p>
            </div>
          </div>
        </div>

        {/* Extra bottom space on phones so the fixed "Order online" bar never covers this line */}
        <div className="border-t border-slate-900 px-4 pb-20 pt-4 text-center text-xs text-slate-500 md:pb-4">
          &copy; 2026 Khaasdaan (www.khaasdaan.pk). All rights reserved. &bull;{' '}
          <Link href="/pos" className="text-slate-600 transition hover:text-amber-400">
            Staff POS
          </Link>
        </div>
      </footer>
    </div>
  );
}

export default PublicSiteChrome;