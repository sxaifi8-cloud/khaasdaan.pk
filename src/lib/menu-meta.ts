export interface AccompanimentMeta {
  id: string;
  label: string;
  quantity?: number;
  mode: 'included' | 'paid';
  extraPrice: number;
}

export interface ParsedMenuMeta {
  discountType?: 'percent' | 'flat';
  discountValue?: number;
  finalPrice?: number;
  accompaniments?: AccompanimentMeta[];
}

const META_PREFIX = '<!--KHAASDAAN_META:';
const META_SUFFIX = ':KHAASDAAN_META-->';

export function parseMenuDescription(rawDesc: string | null | undefined): {
  notes: string;
  meta: ParsedMenuMeta;
} {
  if (!rawDesc) return { notes: '', meta: {} };

  const startIdx = rawDesc.indexOf(META_PREFIX);
  const endIdx = rawDesc.indexOf(META_SUFFIX);

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const notesPart = rawDesc.slice(0, startIdx).trim();
    const jsonPart = rawDesc.slice(startIdx + META_PREFIX.length, endIdx);
    try {
      const parsed = JSON.parse(jsonPart) as ParsedMenuMeta;
      return { notes: notesPart, meta: parsed || {} };
    } catch {
      return { notes: rawDesc.replace(/<!--KHAASDAAN_META:[\s\S]*?:KHAASDAAN_META-->/g, '').trim(), meta: {} };
    }
  }

  return { notes: rawDesc.trim(), meta: {} };
}

export function computeDiscountedAmount(basePrice: number, meta: ParsedMenuMeta) {
  const base = Math.max(0, Number(basePrice || 0));
  const discVal = Math.max(0, Number(meta.discountValue || 0));
  const discType = meta.discountType || 'percent';

  if (discVal <= 0 || base <= 0) {
    return {
      originalPrice: base,
      discountAmount: 0,
      finalPrice: base,
      badgeText: null as string | null,
    };
  }

  const discountAmount =
    discType === 'percent'
      ? Math.round((base * Math.min(100, discVal)) / 100)
      : Math.min(base, discVal);

  const finalPrice = Math.max(0, Math.round(base - discountAmount));
  const badgeText =
    discType === 'percent'
      ? `${Math.min(100, discVal)}% OFF`
      : `Rs. ${discountAmount.toLocaleString()} OFF`;

  return {
    originalPrice: base,
    discountAmount,
    finalPrice,
    badgeText,
  };
}