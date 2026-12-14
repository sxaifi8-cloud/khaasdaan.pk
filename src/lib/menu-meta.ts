// FILE: src/lib/menu-meta.ts
// Parses, strips, and serializes Khaasdaan menu metadata safely.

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
  notes?: string;
  accompaniments?: AccompanimentMeta[];
}

const COMMENT_PREFIX = '<!--KHAASDAAN_META:';
const COMMENT_SUFFIX = ':KHAASDAAN_META-->';
const PLAIN_MARKER = '--KHAASDAAN_META:';

function extractBalancedJson(source: string, startAt: number): {
  jsonStr: string | null;
  endAt: number;
} {
  const firstBrace = source.indexOf('{', startAt);
  if (firstBrace === -1) {
    return { jsonStr: null, endAt: source.length };
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = firstBrace; i < source.length; i++) {
    const ch = source[i];

    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return {
          jsonStr: source.slice(firstBrace, i + 1),
          endAt: i + 1,
        };
      }
    }
  }

  // Fallback if braces were truncated or malformed
  return {
    jsonStr: source.slice(firstBrace).trim(),
    endAt: source.length,
  };
}

function safeParseMetaJson(rawJson: string | null): ParsedMenuMeta {
  if (!rawJson) return {};
  try {
    const parsed = JSON.parse(rawJson);
    if (parsed && typeof parsed === 'object') {
      return parsed as ParsedMenuMeta;
    }
    return {};
  } catch {
    return {};
  }
}

export function parseMenuDescription(rawDesc: string | null | undefined): {
  notes: string;
  meta: ParsedMenuMeta;
} {
  if (!rawDesc || typeof rawDesc !== 'string') {
    return { notes: '', meta: {} };
  }

  let working = rawDesc;
  let collectedMeta: ParsedMenuMeta = {};

  // 1. Handle HTML comment format: <!--KHAASDAAN_META:{...}:KHAASDAAN_META-->
  let commentStart = working.indexOf(COMMENT_PREFIX);
  while (commentStart !== -1) {
    const commentEnd = working.indexOf(COMMENT_SUFFIX, commentStart + COMMENT_PREFIX.length);
    if (commentEnd !== -1) {
      const inner = working.slice(commentStart + COMMENT_PREFIX.length, commentEnd).trim();
      collectedMeta = { ...collectedMeta, ...safeParseMetaJson(inner) };
      working = (
        working.slice(0, commentStart) + working.slice(commentEnd + COMMENT_SUFFIX.length)
      ).trim();
    } else {
      working = working.slice(0, commentStart).trim();
      break;
    }
    commentStart = working.indexOf(COMMENT_PREFIX);
  }

  // 2. Handle plain marker format visible in UI: --KHAASDAAN_META:{...}
  let plainStart = working.indexOf(PLAIN_MARKER);
  while (plainStart !== -1) {
    const before = working.slice(0, plainStart);
    const { jsonStr, endAt } = extractBalancedJson(working, plainStart + PLAIN_MARKER.length);
    if (jsonStr) {
      collectedMeta = { ...collectedMeta, ...safeParseMetaJson(jsonStr) };
    }
    const after = working.slice(endAt);
    working = `${before}${after}`.trim();
    plainStart = working.indexOf(PLAIN_MARKER);
  }

  // Fallback cleanup if any stray marker fragments remain
  working = working
    .replace(/<!--KHAASDAAN_META:[\s\S]*?(:KHAASDAAN_META-->|$)/g, '')
    .replace(/--KHAASDAAN_META:[\s\S]*$/g, '')
    .trim();

  const cleanNotes =
    working || (typeof collectedMeta.notes === 'string' ? collectedMeta.notes.trim() : '');

  return {
    notes: cleanNotes,
    meta: collectedMeta,
  };
}

export function serializeMenuDescription(notes: string, meta?: ParsedMenuMeta): string {
  const cleanNotes = (notes || '').trim();
  const hasMeta =
    meta &&
    (typeof meta.discountValue === 'number' ||
      typeof meta.finalPrice === 'number' ||
      Boolean(meta.discountType) ||
      (Array.isArray(meta.accompaniments) && meta.accompaniments.length > 0));

  if (!hasMeta) {
    return cleanNotes;
  }

  const payload: ParsedMenuMeta = {
    discountType: meta.discountType ?? 'percent',
    discountValue: meta.discountValue ?? 0,
    ...(typeof meta.finalPrice === 'number' ? { finalPrice: meta.finalPrice } : {}),
    ...(Array.isArray(meta.accompaniments) && meta.accompaniments.length > 0
      ? { accompaniments: meta.accompaniments }
      : {}),
  };

  const encoded = `${COMMENT_PREFIX}${JSON.stringify(payload)}${COMMENT_SUFFIX}`;
  return cleanNotes ? `${cleanNotes}\n\n${encoded}` : encoded;
}

export function computeDiscountedAmount(basePrice: number, meta: ParsedMenuMeta) {
  const base = Math.max(0, Number(basePrice || 0));
  const discVal = Math.max(0, Number(meta.discountValue || 0));
  const discType = meta.discountType || 'percent';

  if (base <= 0) {
    return {
      originalPrice: 0,
      discountAmount: 0,
      finalPrice: 0,
      badgeText: null as string | null,
    };
  }

  if (discVal <= 0) {
    const explicitFinal =
      typeof meta.finalPrice === 'number' && meta.finalPrice >= 0
        ? Math.round(meta.finalPrice)
        : base;
    return {
      originalPrice: base,
      discountAmount: Math.max(0, base - explicitFinal),
      finalPrice: explicitFinal,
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