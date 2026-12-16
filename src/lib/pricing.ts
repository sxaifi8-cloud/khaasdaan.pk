// FILE: src/lib/pricing.ts
// Reads the product discount saved by the admin menu page.

export function applyDiscount(price: number, description?: string | null): number {
  const match = description?.match(/<!--KHAASDAAN_META:([\s\S]*?):KHAASDAAN_META-->/);
  if (!match) return price;
  try {
    const meta = JSON.parse(match[1]);
    const value = Math.max(0, Number(meta.discountValue) || 0);
    const off =
      meta.discountType === 'flat' ? value : Math.round((price * Math.min(value, 100)) / 100);
    return Math.max(0, Math.round(price - off));
  } catch {
    return price;
  }
}