// File: src/app/admin/menu/page.tsx
'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Plus,
  Trash2,
  Upload,
  Layers,
  Sparkles,
  CheckCircle2,
  XCircle,
  ImageIcon,
  Pencil,
  RotateCcw,
  Percent,
  Tag,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface VariantDraft {
  id?: string;
  label: string;
  price: string;
}

interface MenuVariantRow {
  id: string;
  label: string;
  price: number;
  sort_order: number;
}

interface AccompanimentOption {
  id: string;
  label: string;
  enabled: boolean;
  quantity: string;
  mode: 'included' | 'paid';
  extraPrice: string;
}

interface SavedAccompaniment {
  id: string;
  label: string;
  quantity?: number;
  mode: 'included' | 'paid';
  extraPrice: number;
}

interface MenuMetadata {
  notes?: string;
  discountType?: 'percent' | 'flat';
  discountValue?: number;
  finalPrice?: number;
  accompaniments?: SavedAccompaniment[];
}

interface MenuItemRecord {
  id: string;
  name: string;
  category: string;
  description: string | null;
  kitchen_station: string;
  base_price: number;
  image_url: string | null;
  is_deal: boolean;
  is_available: boolean;
  item_variants: MenuVariantRow[];
}

const META_PREFIX = '<!--KHAASDAAN_META:';
const META_SUFFIX = ':KHAASDAAN_META-->';

const DEFAULT_ACCOMPANIMENTS: AccompanimentOption[] = [
  { id: 'naan', label: 'Roghni Naan', enabled: false, quantity: '4', mode: 'included', extraPrice: '90' },
  { id: 'roti', label: 'Tandoori Roti', enabled: false, quantity: '4', mode: 'included', extraPrice: '50' },
  { id: 'raita', label: 'Raita', enabled: false, quantity: '1', mode: 'included', extraPrice: '0' },
  { id: 'rice', label: 'Rice', enabled: false, quantity: '1', mode: 'included', extraPrice: '0' },
  { id: 'cold_drink', label: 'Cold Drink (1.5L / Can)', enabled: false, quantity: '1', mode: 'paid', extraPrice: '250' },
  { id: 'salad_chutney', label: 'Salad & Mint Chutney', enabled: false, quantity: '1', mode: 'included', extraPrice: '0' },
];

function encodeDescriptionWithMeta(plainText: string, meta: MenuMetadata): string {
  const cleanNotes = plainText.trim();
  const hasMeta =
    Boolean(meta.discountValue && meta.discountValue > 0) ||
    Boolean(meta.accompaniments && meta.accompaniments.length > 0);

  if (!hasMeta) return cleanNotes;
  const serialized = JSON.stringify({ ...meta, notes: cleanNotes });
  return `${cleanNotes}${cleanNotes ? '\n' : ''}${META_PREFIX}${serialized}${META_SUFFIX}`;
}

function decodeDescriptionAndMeta(rawDesc: string | null): {
  notes: string;
  meta: MenuMetadata;
} {
  if (!rawDesc) {
    return { notes: '', meta: {} };
  }

  const startIdx = rawDesc.indexOf(META_PREFIX);
  const endIdx = rawDesc.indexOf(META_SUFFIX);

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const jsonPart = rawDesc.slice(startIdx + META_PREFIX.length, endIdx);
    const beforeMeta = rawDesc.slice(0, startIdx).trim();
    try {
      const parsed = JSON.parse(jsonPart) as MenuMetadata;
      const notesFromMeta = typeof parsed.notes === 'string' ? parsed.notes.trim() : '';
      return {
        notes: notesFromMeta || beforeMeta,
        meta: parsed || {},
      };
    } catch {
      return {
        notes: beforeMeta,
        meta: {},
      };
    }
  }

  return { notes: rawDesc.trim(), meta: {} };
}

function buildAccompanimentDrafts(saved?: MenuMetadata['accompaniments']): AccompanimentOption[] {
  const base = DEFAULT_ACCOMPANIMENTS.map((def) => {
    const found = saved?.find(
      (s) => s.id === def.id || s.label.toLowerCase() === def.label.toLowerCase()
    );
    if (found) {
      return {
        ...def,
        enabled: true,
        quantity: String(Math.max(1, Number(found.quantity) || 1)),
        mode: found.mode || 'included',
        extraPrice: String(found.extraPrice ?? 0),
      };
    }
    return { ...def };
  });

  const customSaved = (saved || []).filter(
    (s) =>
      !DEFAULT_ACCOMPANIMENTS.some(
        (def) => def.id === s.id || def.label.toLowerCase() === s.label.toLowerCase()
      )
  );

  customSaved.forEach((c, idx) => {
    base.push({
      id: c.id || `custom-${Date.now()}-${idx}`,
      label: c.label,
      enabled: true,
      quantity: String(Math.max(1, Number(c.quantity) || 1)),
      mode: c.mode || 'paid',
      extraPrice: String(c.extraPrice ?? 0),
    });
  });

  return base;
}

const STATION_NAMES = [
  'BBQ STATION',
  'FISH STATION',
  'CHAPLI KEBAB STATION',
  'CHICKEN KARAHI & HANDI STATION',
  'DAAL STATION',
  'BALOCHI & TRADITIONAL SPECIAL',
  'DUM PUKHT',
  'BREAD CORNER',
  'BEVERAGES',
  'SALAD BAR',
];

type TextStyle = 'title' | 'upper' | 'lower';

function applyStyle(text: string, style: TextStyle): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (style === 'upper') return clean.toUpperCase();
  if (style === 'lower') return clean.toLowerCase();
  return clean
    .toLowerCase()
    .replace(/(^|[\s(/-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase())
    .replace(/\bbbq\b/gi, 'BBQ')
    .replace(/(\d)l\b/g, '$1L');
}

// Keeps the first spelling of each name, ignoring capital/small letters
function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, string>();
  for (const name of names) {
    const key = name.trim().toLowerCase();
    if (key && !seen.has(key)) seen.set(key, name.trim());
  }
  return Array.from(seen.values());
}

function SelectOrType({
  value,
  options,
  onChange,
  onBlur,
  placeholder,
}: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  onBlur: () => void;
  placeholder: string;
}) {
  const [typing, setTyping] = useState(false);
  const match = options.find((o) => o.toLowerCase() === value.trim().toLowerCase());
  const showInput = typing || (value !== '' && !match);
  const className =
    'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-amber-500 focus:outline-none';

  return (
    <>
      <select
        required={!showInput}
        value={showInput ? '__new__' : match ?? ''}
        onChange={(e) => {
          const isNew = e.target.value === '__new__';
          setTyping(isNew);
          onChange(isNew ? '' : e.target.value);
        }}
        className={className}
      >
        <option value="" disabled>
          Select...
        </option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
        <option value="__new__">+ Add new name...</option>
      </select>
      {showInput && (
        <input
          required
          autoFocus
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            setTyping(true);
            onChange(e.target.value);
          }}
          onBlur={() => {
            if (value.trim()) setTyping(false);
            onBlur();
          }}
          className={className}
        />
      )}
    </>
  );
}

// Client-side image compression before uploading to Supabase Storage
async function compressImageFile(file: File, maxWidth = 800, quality = 0.8): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxWidth / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Canvas not supported'));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Image compression failed'))),
        'image/webp',
        quality
      );
    };
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = url;
  });
}

export default function AdminMenuPage() {
  const [items, setItems] = useState<MenuItemRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit state (null = creating a new dish/deal)
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);

  // Custom text & pricing form states
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [kitchenStation, setKitchenStation] = useState('main');
  const [basePrice, setBasePrice] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'flat'>('percent');
  const [discountValue, setDiscountValue] = useState('0');
  const [description, setDescription] = useState('');
  const [isDeal, setIsDeal] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [accompaniments, setAccompaniments] = useState<AccompanimentOption[]>(() =>
    buildAccompanimentDrafts()
  );
  const [customSideLabel, setCustomSideLabel] = useState('');
  const [customSideQty, setCustomSideQty] = useState('1');
  const [customSidePrice, setCustomSidePrice] = useState('0');

  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [textStyle, setTextStyle] = useState<TextStyle>('title');

  useEffect(() => {
    try {
      const saved = localStorage.getItem('menu-text-style');
      if (saved === 'title' || saved === 'upper' || saved === 'lower') setTextStyle(saved);
    } catch {}
  }, []);

  const categoryOptions = uniqueNames(
    [...STATION_NAMES, ...items.map((i) => i.category || '')].map((n) => applyStyle(n, textStyle))
  );
  const stationOptions = uniqueNames([
    ...items.map((i) => i.kitchen_station || ''),
    'main',
    ...STATION_NAMES.map((n) => applyStyle(n, textStyle)),
  ]);

  // Existing station names stay as saved, so kitchen tickets still match
  const formatStation = (value: string) =>
    stationOptions.find((o) => o.toLowerCase() === value.trim().toLowerCase()) ??
    applyStyle(value, textStyle);

  const changeTextStyle = (style: TextStyle) => {
    setTextStyle(style);
    try {
      localStorage.setItem('menu-text-style', style);
    } catch {}
    setName((v) => applyStyle(v, style));
    setCategory((v) => applyStyle(v, style));
    setVariants((prev) => prev.map((v) => ({ ...v, label: applyStyle(v.label, style) })));
  };

  const fetchCatalog = useCallback(async () => {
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
      .order('created_at', { ascending: false });

    if (!error && data) {
      const normalized = (data as unknown as MenuItemRecord[]).map((row) => ({
        ...row,
        item_variants: [...(row.item_variants || [])].sort(
          (a, b) => (a.sort_order || 0) - (b.sort_order || 0)
        ),
      }));
      setItems(normalized);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const numericBasePrice = useMemo(() => {
    if (basePrice !== '' && !Number.isNaN(Number(basePrice))) {
      return Math.max(0, Number(basePrice));
    }
    const firstValidVariant = variants.find(
      (v) => v.label.trim() !== '' && v.price !== '' && !Number.isNaN(Number(v.price))
    );
    return firstValidVariant ? Math.max(0, Number(firstValidVariant.price)) : 0;
  }, [basePrice, variants]);

  const pricingSummary = useMemo(() => {
    const rawDisc = Math.max(0, Number(discountValue) || 0);
    const clampedPercent = Math.min(100, rawDisc);
    const discountAmount =
      discountType === 'percent'
        ? Math.round((numericBasePrice * clampedPercent) / 100)
        : Math.min(numericBasePrice, rawDisc);
    const finalPrice = Math.max(0, Math.round(numericBasePrice - discountAmount));
    return {
      discountAmount,
      finalPrice,
      effectivePercent:
        numericBasePrice > 0 ? Math.round((discountAmount / numericBasePrice) * 100) : 0,
    };
  }, [numericBasePrice, discountType, discountValue]);

  const resetForm = () => {
    setEditingItemId(null);
    setExistingImageUrl(null);
    setName('');
    setCategory('');
    setKitchenStation('main');
    setBasePrice('');
    setDiscountType('percent');
    setDiscountValue('0');
    setDescription('');
    setIsDeal(false);
    setImageFile(null);
    setImagePreview(null);
    setVariants([]);
    setAccompaniments(buildAccompanimentDrafts());
    setCustomSideLabel('');
    setCustomSideQty('1');
    setCustomSidePrice('0');
  };

  const startEditingItem = (item: MenuItemRecord) => {
    const { notes, meta } = decodeDescriptionAndMeta(item.description);
    setEditingItemId(item.id);
    setExistingImageUrl(item.image_url);
    setName(item.name);
    setCategory(item.category || 'General');
    setKitchenStation(item.kitchen_station || 'main');
    setBasePrice(String(item.base_price ?? 0));
    setDiscountType(meta.discountType || 'percent');
    setDiscountValue(String(meta.discountValue ?? 0));
    setDescription(notes);
    setIsDeal(Boolean(item.is_deal));
    setImageFile(null);
    setImagePreview(item.image_url);
    setVariants(
      (item.item_variants || []).map((v) => ({
        id: v.id,
        label: v.label,
        price: String(v.price),
      }))
    );
    setAccompaniments(buildAccompanimentDrafts(meta.accompaniments));
    setFeedback(`Editing "${item.name}" — adjust discount, sides/quantities, or variants and save.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const addVariantRow = () => {
    setVariants((prev) => [...prev, { label: '', price: '' }]);
  };

  const updateVariantRow = (index: number, field: 'label' | 'price', value: string) => {
    setVariants((prev) =>
      prev.map((v, idx) => (idx === index ? { ...v, [field]: value } : v))
    );
  };

  const removeVariantRow = (index: number) => {
    setVariants((prev) => prev.filter((_, idx) => idx !== index));
  };

  const toggleAccompaniment = (id: string) => {
    setAccompaniments((prev) =>
      prev.map((acc) => (acc.id === id ? { ...acc, enabled: !acc.enabled } : acc))
    );
  };

  const updateAccompanimentField = (
    id: string,
    patch: Partial<Pick<AccompanimentOption, 'mode' | 'extraPrice' | 'label' | 'quantity'>>
  ) => {
    setAccompaniments((prev) =>
      prev.map((acc) => (acc.id === id ? { ...acc, ...patch } : acc))
    );
  };

  const handleAddCustomAccompaniment = () => {
    const cleanLabel = customSideLabel.trim();
    if (!cleanLabel) return;
    const qtyNum = Math.max(1, parseInt(customSideQty, 10) || 1);
    const priceNum = Math.max(0, Number(customSidePrice) || 0);
    setAccompaniments((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: applyStyle(cleanLabel, textStyle),
        enabled: true,
        quantity: String(qtyNum),
        mode: priceNum > 0 ? 'paid' : 'included',
        extraPrice: String(priceNum),
      },
    ]);
    setCustomSideLabel('');
    setCustomSideQty('1');
    setCustomSidePrice('0');
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setSaving(true);
    setFeedback(null);

    try {
      let resolvedImageUrl: string | null = editingItemId ? existingImageUrl : null;

      if (imageFile) {
        const compressedBlob = await compressImageFile(imageFile);
        const fileName = `${Date.now()}-${name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')}.webp`;

        const { error: uploadError } = await supabase.storage
          .from('menu-images')
          .upload(fileName, compressedBlob, { contentType: 'image/webp' });

        if (uploadError) throw uploadError;

        const { data: publicUrlData } = supabase.storage
          .from('menu-images')
          .getPublicUrl(fileName);

        resolvedImageUrl = publicUrlData.publicUrl;
      }

      const validVariants = variants.filter(
        (v) => v.label.trim() !== '' && v.price !== '' && !Number.isNaN(Number(v.price))
      );

      const resolvedBasePrice = numericBasePrice;
      const cleanStation = formatStation(kitchenStation) || 'main';
      const cleanCategory = applyStyle(category, textStyle) || 'General';
      const cleanName = applyStyle(name, textStyle);
      const cleanDiscVal = Math.max(0, Number(discountValue) || 0);

      const activeAccompaniments: SavedAccompaniment[] = accompaniments
        .filter((acc) => acc.enabled && acc.label.trim() !== '')
        .map((acc) => ({
          id: acc.id,
          label: acc.label.trim(),
          quantity: Math.max(1, parseInt(acc.quantity, 10) || 1),
          mode: acc.mode,
          extraPrice: acc.mode === 'paid' ? Math.max(0, Number(acc.extraPrice) || 0) : 0,
        }));

      const metaToSave: MenuMetadata = {
        notes: description.trim(),
        discountType,
        discountValue: cleanDiscVal,
        finalPrice: pricingSummary.finalPrice,
        accompaniments: activeAccompaniments,
      };

      const encodedDescription = encodeDescriptionWithMeta(description, metaToSave) || null;

      let targetItemId = editingItemId;

      if (editingItemId) {
        const { error: updateError } = await supabase
          .from('menu_items')
          .update({
            name: cleanName,
            category: cleanCategory,
            description: encodedDescription,
            kitchen_station: cleanStation,
            base_price: resolvedBasePrice,
            image_url: resolvedImageUrl,
            is_deal: isDeal,
          })
          .eq('id', editingItemId);

        if (updateError) throw updateError;

        const { error: delVarError } = await supabase
          .from('item_variants')
          .delete()
          .eq('menu_item_id', editingItemId);

        if (delVarError) throw delVarError;
      } else {
        const { data: insertedItem, error: itemError } = await supabase
          .from('menu_items')
          .insert({
            name: cleanName,
            category: cleanCategory,
            description: encodedDescription,
            kitchen_station: cleanStation,
            base_price: resolvedBasePrice,
            image_url: resolvedImageUrl,
            is_deal: isDeal,
            is_available: true,
          })
          .select('id')
          .single();

        if (itemError) throw itemError;
        targetItemId = insertedItem.id;
      }

      if (targetItemId && validVariants.length > 0) {
        const variantRows = validVariants.map((v, idx) => ({
          menu_item_id: targetItemId,
          label: applyStyle(v.label, textStyle),
          price: Number(v.price),
          is_default: idx === 0,
          sort_order: idx + 1,
        }));

        const { error: varError } = await supabase
          .from('item_variants')
          .insert(variantRows);

        if (varError) throw varError;
      }

      const wasEditing = Boolean(editingItemId);
      resetForm();
      setFeedback(
        wasEditing
          ? 'Updated item, discount & sides are now live on POS & /order!'
          : 'New item, discount & sides saved and live on POS & /order!'
      );
      await fetchCatalog();
    } catch (err: any) {
      setFeedback(`Error: ${err.message || 'Failed to save menu item'}`);
    } finally {
      setSaving(false);
    }
  };

  const query = search.trim().toLowerCase();
  const filteredItems = items.filter(
    (item) =>
      item.name.toLowerCase().includes(query) ||
      (item.category || '').toLowerCase().includes(query)
  );

  const toggleAvailability = async (item: MenuItemRecord) => {
    await supabase
      .from('menu_items')
      .update({ is_available: !item.is_available })
      .eq('id', item.id);
    fetchCatalog();
  };

  const handleDeleteItem = async (id: string) => {
    if (!confirm('Delete this menu item and its variants?')) return;
    await supabase.from('menu_items').delete().eq('id', id);
    if (editingItemId === id) {
      resetForm();
    }
    fetchCatalog();
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900">
              Menu, Variants &amp; Deals Manager
            </h1>
            <p className="text-xs text-slate-500">
              Configure pricing, discounts, sides with quantities (Naan, Roti, Raita, Rice, Cold Drink) &amp; variants
            </p>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
          {items.length} Live Products
        </span>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          {feedback}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Form: Add / Edit Product / Deal + Discount + Sides + Variants */}
        <form
          onSubmit={handleSaveItem}
          className="lg:col-span-6 xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4 h-fit"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-800">
              {editingItemId ? 'Edit Menu Item or Deal' : 'Add New Menu Item or Deal'}
            </h2>
            {editingItemId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Cancel</span>
              </button>
            )}
          </div>

          {/* Photo Upload */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Product Image (Auto-Compressed WebP)
            </label>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 hover:border-amber-500 transition">
              {imagePreview ? (
                <img
                  src={imagePreview}
                  alt="Preview"
                  className="h-32 w-32 rounded-lg object-cover shadow-xs"
                />
              ) : (
                <div className="flex flex-col items-center text-slate-500">
                  <Upload className="h-6 w-6 mb-1 text-slate-400" />
                  <span className="text-xs font-semibold">Click to select food photo</span>
                  <span className="text-[10px] text-slate-400">JPG, PNG, or WebP</span>
                </div>
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleImagePick}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">Letter Style</label>
            <select
              value={textStyle}
              onChange={(e) => changeTextStyle(e.target.value as TextStyle)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
            >
              <option value="title">First Letter Capital</option>
              <option value="upper">ALL CAPITAL</option>
              <option value="lower">all small</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">Item / Deal Name *</label>
            <input
              required
              type="text"
              placeholder="Type any custom item or deal name..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setName(applyStyle(name, textStyle))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700">Category *</label>
              <SelectOrType
                value={category}
                options={categoryOptions}
                onChange={setCategory}
                onBlur={() => setCategory((v) => applyStyle(v, textStyle))}
                placeholder="Type new category..."
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">Kitchen Station *</label>
              <SelectOrType
                value={kitchenStation}
                options={stationOptions}
                onChange={setKitchenStation}
                onBlur={() => setKitchenStation((v) => formatStation(v))}
                placeholder="Type new station..."
              />
            </div>
          </div>

          {/* Base Price, Discount & Calculated Final Price */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-amber-600" />
                Pricing &amp; Discount Calculator
              </span>
              <label className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isDeal}
                  onChange={(e) => setIsDeal(e.target.checked)}
                  className="rounded border-amber-400"
                />
                <Sparkles className="h-3 w-3 text-amber-600" />
                <span>Combo Deal</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700">
                  Base Price (Rs.) *
                </label>
                <input
                  required={variants.length === 0}
                  type="number"
                  min={0}
                  placeholder="1650"
                  value={basePrice}
                  onChange={(e) => setBasePrice(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700">
                  Discount Type
                </label>
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as 'percent' | 'flat')}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold focus:border-amber-500 focus:outline-none"
                >
                  <option value="percent">Percentage (%)</option>
                  <option value="flat">Flat Amount (Rs.)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700">
                  Discount {discountType === 'percent' ? '(%)' : '(Rs.)'}
                </label>
                <div className="relative mt-1">
                  <input
                    type="number"
                    min={0}
                    max={discountType === 'percent' ? 100 : undefined}
                    step="any"
                    placeholder="0"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 pr-7 text-xs font-semibold focus:border-amber-500 focus:outline-none"
                  />
                  <Percent className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                </div>
              </div>
            </div>

            {/* Live Final Price Banner */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs">
              <div className="text-slate-600">
                <span>Discount Off: </span>
                <strong className="text-rose-700">
                  -Rs. {pricingSummary.discountAmount.toLocaleString()}
                </strong>
                {pricingSummary.effectivePercent > 0 && (
                  <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                    {pricingSummary.effectivePercent}% OFF
                  </span>
                )}
              </div>
              <div className="text-right">
                <span className="text-[11px] font-bold text-emerald-900">Final Price: </span>
                <span className="text-sm font-black text-emerald-800">
                  Rs. {pricingSummary.finalPrice.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Sides & Accompaniments with Quantity (Naan, Roti, Raita, Rice, Cold Drink + Custom) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
            <div>
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                Sides &amp; Accompaniments (Naan, Roti, Raita, Rice, Drink)
              </div>
              <div className="text-[10px] text-slate-500">
                Check items, set exact Qty (e.g. 6 Naan, 4 Roti, 1 Raita), and mark Included or Paid Add-On
              </div>
            </div>

            <div className="space-y-2">
              {accompaniments.map((acc) => (
                <div
                  key={acc.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                    acc.enabled
                      ? 'border-amber-300 bg-white shadow-2xs'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  <label className="flex cursor-pointer items-center gap-2 font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={acc.enabled}
                      onChange={() => toggleAccompaniment(acc.id)}
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    <span>{acc.label}</span>
                  </label>

                  {acc.enabled && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-bold uppercase text-slate-500">
                          Qty:
                        </span>
                        <input
                          type="number"
                          min={1}
                          value={acc.quantity}
                          onChange={(e) =>
                            updateAccompanimentField(acc.id, { quantity: e.target.value })
                          }
                          className="w-14 rounded border border-slate-300 bg-white px-2 py-1 text-center text-[11px] font-bold text-slate-900"
                          title="Quantity included or offered"
                        />
                      </div>

                      <select
                        value={acc.mode}
                        onChange={(e) =>
                          updateAccompanimentField(acc.id, {
                            mode: e.target.value as 'included' | 'paid',
                            extraPrice: e.target.value === 'included' ? '0' : acc.extraPrice,
                          })
                        }
                        className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-800"
                      >
                        <option value="included">Included (Free)</option>
                        <option value="paid">Paid Add-On (+Rs.)</option>
                      </select>

                      {acc.mode === 'paid' && (
                        <input
                          type="number"
                          min={0}
                          placeholder="Rs."
                          value={acc.extraPrice}
                          onChange={(e) =>
                            updateAccompanimentField(acc.id, { extraPrice: e.target.value })
                          }
                          className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold"
                        />
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Add Custom Side / Add-On with Quantity */}
            <div className="grid grid-cols-3 gap-2 border-t border-slate-200 pt-2.5">
              <input
                type="text"
                placeholder="Custom item (e.g. Garlic Naan, Pulao)..."
                value={customSideLabel}
                onChange={(e) => setCustomSideLabel(e.target.value)}
              onBlur={() => setCustomSideLabel(applyStyle(customSideLabel, textStyle))}
                className="col-span-3 min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
              />
              <input
                type="number"
                min={1}
                placeholder="Qty"
                value={customSideQty}
                onChange={(e) => setCustomSideQty(e.target.value)}
                className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center text-xs font-bold focus:border-amber-500 focus:outline-none"
                title="Quantity"
              />
              <input
                type="number"
                min={0}
                placeholder="Rs. 0"
                value={customSidePrice}
                onChange={(e) => setCustomSidePrice(e.target.value)}
                className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
                title="Extra Price (0 = Included Free)"
              />
              <button
                type="button"
                onClick={handleAddCustomAccompaniment}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-slate-700"
              >
                <Plus className="h-3 w-3" />
                <span>Add</span>
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">
              Description / Deal Contents (Custom Text)
            </label>
            <textarea
              rows={2}
              placeholder="Write custom dish details, ingredients, or deal items..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
            />
          </div>

          {/* Variants Section */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-extrabold text-slate-800">
                  Size / Portion Variants
                </div>
                <div className="text-[10px] text-slate-500">
                  e.g. Half, Full, Family. For items sold by weight, use Per KG.
                </div>
              </div>
              <button
                type="button"
                onClick={addVariantRow}
                className="inline-flex items-center gap-1 shrink-0 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-2 text-[11px] font-bold text-white hover:bg-slate-800"
              >
                <Plus className="h-3 w-3" />
                <span>Add Variant</span>
              </button>
            </div>

            {variants.length > 0 && (
              <div className="flex gap-2 text-[11px] font-bold text-slate-600">
                <span className="flex-1">Size name</span>
                <span className="w-24">Price (Rs.)</span>
                <span className="w-7" />
              </div>
            )}

            {variants.map((v, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Custom variant label"
                  value={v.label}
                  onChange={(e) => updateVariantRow(idx, 'label', e.target.value)}
                  onBlur={() => updateVariantRow(idx, 'label', applyStyle(v.label, textStyle))}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Price"
                  value={v.price}
                  onChange={(e) => updateVariantRow(idx, 'price', e.target.value)}
                  className="w-24 shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => removeVariantRow(idx)}
                  className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-amber-500 py-2.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {saving
              ? editingItemId
                ? 'Updating Item...'
                : 'Uploading & Saving...'
              : editingItemId
              ? 'Update Menu Item & Variants'
              : 'Save Menu Item'}
          </button>
        </form>

        {/* Right List: Live Catalog */}
        <div className="lg:col-span-6 xl:col-span-7 space-y-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product by name or category..."
            aria-label="Search products"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-amber-500 focus:outline-none"
          />
          {!loading && items.length > 0 && filteredItems.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
              No product matches your search.
            </p>
          )}
          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              Loading menu catalog...
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              No items in Supabase yet. Use the form on the left to add your first dish or deal!
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filteredItems.map((item) => {
                const { notes, meta } = decodeDescriptionAndMeta(item.description);
                const baseVal = Number(item.base_price || 0);
                const discVal = Number(meta.discountValue || 0);
                const discType = meta.discountType || 'percent';
                const discAmt =
                  discVal > 0
                    ? discType === 'percent'
                      ? Math.round((baseVal * Math.min(100, discVal)) / 100)
                      : Math.min(baseVal, discVal)
                    : 0;
                const finalVal =
                  typeof meta.finalPrice === 'number'
                    ? meta.finalPrice
                    : Math.max(0, Math.round(baseVal - discAmt));
                const sides = meta.accompaniments || [];

                return (
                  <div
                    key={item.id}
                    className={`flex flex-col justify-between rounded-xl border bg-white p-3.5 shadow-2xs transition ${
                      editingItemId === item.id
                        ? 'border-amber-500 ring-2 ring-amber-200'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex gap-3">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          className="h-16 w-16 shrink-0 rounded-lg object-cover border border-slate-200"
                        />
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                          <ImageIcon className="h-6 w-6" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-1">
                          <h3 className="truncate text-sm font-bold text-slate-900">
                            {item.name}
                          </h3>
                          <div className="flex shrink-0 items-center gap-1">
                            {discAmt > 0 && (
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                                {discType === 'percent'
                                  ? `${discVal}% OFF`
                                  : `-Rs.${discAmt}`}
                              </span>
                            )}
                            {item.is_deal && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                DEAL
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {item.category} • {item.kitchen_station}
                        </p>
                        <div className="mt-1 flex items-center gap-2 text-xs font-extrabold text-slate-900">
                          <span>Final: Rs. {finalVal.toLocaleString()}</span>
                          {discAmt > 0 && (
                            <span className="text-[11px] font-medium text-slate-400 line-through">
                              Rs. {baseVal.toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {notes && (
                      <p className="mt-2 line-clamp-2 text-[11px] text-slate-500">
                        {notes}
                      </p>
                    )}

                    {/* Sides / Accompaniments Pills with Quantity */}
                    {sides.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1 border-t border-slate-100 pt-2">
                        {sides.map((s) => {
                          const qty = Math.max(1, Number(s.quantity) || 1);
                          return (
                            <span
                              key={s.id}
                              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                                s.mode === 'included'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-sky-50 text-sky-800 border border-sky-200'
                              }`}
                            >
                              {qty}× {s.label}:{' '}
                              {s.mode === 'included'
                                ? 'Included'
                                : `+Rs. ${Number(s.extraPrice || 0).toLocaleString()}`}
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* Variants Pills */}
                    {item.item_variants && item.item_variants.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-100 pt-2">
                        {item.item_variants.map((v) => (
                          <span
                            key={v.id}
                            className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                          >
                            {v.label}: Rs. {Number(v.price).toLocaleString()}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Controls */}
                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() => toggleAvailability(item)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                          item.is_available
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {item.is_available ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> In Stock
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3.5 w-3.5" /> Out of Stock
                          </>
                        )}
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditingItem(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:bg-amber-50 hover:border-amber-300"
                          title="Edit Item & Variants"
                        >
                          <Pencil className="h-3 w-3 text-amber-700" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete Item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}