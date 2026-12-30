'use client';

import React, { useState, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Lock,
  LogOut,
  Plus,
  Pencil,
  Trash2,
  Copy,
  Upload,
  Image as ImageIcon,
  Search,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  FolderKanban,
  RotateCcw,
  ExternalLink,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  Utensils,
} from 'lucide-react';
import type { MenuItem, PriceVariant } from '@/data/restaurantData';

interface MenuCategory {
  id: string;
  name: string;
}

interface MenuData {
  categories: MenuCategory[];
  items: MenuItem[];
}

interface AdminClientProps {
  initialAuthenticated: boolean;
  initialUsername: string;
  initialMenu: MenuData | null;
  redirectOnLogin?: string;
}

type PricingMode = 'single' | 'variants' | 'seasonal';

interface DishFormState {
  id: string;
  name: string;
  category: string;
  pricingMode: PricingMode;
  price: string;
  priceDisplay: string;
  priceVariants: { label: string; price: string }[];
  isVeg: boolean;
  subCategory: '' | 'Veg' | 'Non-Veg';
  portion: string;
  specialOffer: string;
  isParcelOnly: boolean;
  tagsText: string;
  description: string;
  image: string;
}

const MAX_IMAGE_BYTES = 1 * 1024 * 1024; // 1 MB

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function buildEmptyForm(defaultCategory: string): DishFormState {
  return {
    id: '',
    name: '',
    category: defaultCategory,
    pricingMode: 'single',
    price: '',
    priceDisplay: '',
    priceVariants: [
      { label: 'Half (H)', price: '' },
      { label: 'Full (F)', price: '' },
    ],
    isVeg: false,
    subCategory: '',
    portion: '',
    specialOffer: '',
    isParcelOnly: false,
    tagsText: '',
    description: '',
    image: '',
  };
}

function itemToForm(item: MenuItem): DishFormState {
  const pricingMode: PricingMode = item.isSeasonalPrice
    ? 'seasonal'
    : item.priceVariants && item.priceVariants.length > 0
      ? 'variants'
      : 'single';

  return {
    id: item.id,
    name: item.name,
    category: item.category,
    pricingMode,
    price: String(item.price ?? 0),
    priceDisplay: item.priceDisplay ?? '',
    priceVariants:
      item.priceVariants && item.priceVariants.length > 0
        ? item.priceVariants.map((v) => ({ label: v.label, price: String(v.price) }))
        : [
            { label: 'Half (H)', price: '' },
            { label: 'Full (F)', price: '' },
          ],
    isVeg: Boolean(item.isVeg),
    subCategory: item.subCategory ?? '',
    portion: item.portion ?? '',
    specialOffer: item.specialOffer ?? '',
    isParcelOnly: Boolean(item.isParcelOnly),
    tagsText: item.tags?.join(', ') ?? '',
    description: item.description ?? '',
    image: item.image ?? '',
  };
}

function formatPriceLabel(item: MenuItem): string {
  if (item.priceDisplay) return item.priceDisplay;
  if (item.isSeasonalPrice) return 'Seasonal Price';
  return `₹${item.price}`;
}

export const AdminClient: React.FC<AdminClientProps> = ({
  initialAuthenticated,
  initialUsername,
  initialMenu,
  redirectOnLogin,
}) => {
  const router = useRouter();
  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [username, setUsername] = useState(initialUsername);
  const [menu, setMenu] = useState<MenuData>(
    initialMenu ?? { categories: [], items: [] }
  );

  // Login form state
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Filter & feedback state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedDiet, setSelectedDiet] = useState<'all' | 'veg' | 'non-veg'>('all');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Editor modals
  const [isDishModalOpen, setIsDishModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [formState, setFormState] = useState<DishFormState>(() =>
    buildEmptyForm(
      initialMenu?.categories.find((c) => c.id !== 'all')?.id ?? 'soups'
    )
  );
  const [formError, setFormError] = useState<string | null>(null);

  // Upload & existing image picker state
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isImagePickerOpen, setIsImagePickerOpen] = useState(false);
  const [imageGallery, setImageGallery] = useState<{
    uploaded: string[];
    library: string[];
  } | null>(null);
  const [loadingImages, setLoadingImages] = useState(false);
  const [imageSearch, setImageSearch] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Category manager & confirm modals
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<MenuItem | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const editableCategories = useMemo(
    () => menu.categories.filter((c) => c.id !== 'all'),
    [menu.categories]
  );

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUser, password: loginPass }),
      });
      const data = (await res.json()) as { error?: string; username?: string };

      if (!res.ok) {
        setLoginError(data.error || 'Login failed. Please check your credentials.');
        setLoggingIn(false);
        return;
      }

      const menuRes = await fetch('/api/admin/menu', { cache: 'no-store' });
      if (!menuRes.ok) {
        setLoginError('Signed in, but failed to load menu data.');
        setLoggingIn(false);
        return;
      }
      const menuData = (await menuRes.json()) as MenuData;
      setMenu(menuData);
      setUsername(data.username || loginUser);
      setAuthenticated(true);
      setLoginPass('');
      if (redirectOnLogin) {
        router.replace(redirectOnLogin);
        router.refresh();
      }
    } catch {
      setLoginError('Network error while signing in. Please try again.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/admin/logout', { method: 'POST' });
    setAuthenticated(false);
    setUsername('');
    setMenu({ categories: [], items: [] });
    router.replace('/admin/login');
  };

  const saveMenuToServer = async (
    nextCategories: MenuCategory[],
    nextItems: MenuItem[],
    successMessage: string
  ): Promise<boolean> => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/menu', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categories: nextCategories.filter((c) => c.id !== 'all'),
          items: nextItems,
        }),
      });
      const payload = (await res.json()) as MenuData & { error?: string };

      if (res.status === 401) {
        setAuthenticated(false);
        showToast('error', 'Session expired. Please sign in again.');
        return false;
      }
      if (!res.ok) {
        showToast('error', payload.error || 'Failed to save menu.');
        return false;
      }

      setMenu({ categories: payload.categories, items: payload.items });
      showToast('success', successMessage);
      return true;
    } catch {
      showToast('error', 'Network error while saving menu.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const openAddDishModal = () => {
    const fallbackCategory =
      selectedCategory !== 'all'
        ? selectedCategory
        : editableCategories[0]?.id ?? 'soups';
    setEditingItemId(null);
    setFormState(buildEmptyForm(fallbackCategory));
    setFormError(null);
    setUploadError(null);
    setIsDishModalOpen(true);
  };

  const openEditDishModal = (item: MenuItem) => {
    setEditingItemId(item.id);
    setFormState(itemToForm(item));
    setFormError(null);
    setUploadError(null);
    setIsDishModalOpen(true);
  };

  const handleDuplicateItem = async (item: MenuItem) => {
    const existingIds = new Set(menu.items.map((i) => i.id));
    let copyId = `${item.id}-copy`;
    let suffix = 2;
    while (existingIds.has(copyId)) {
      copyId = `${item.id}-copy-${suffix}`;
      suffix += 1;
    }

    const cloned: MenuItem = {
      ...item,
      id: copyId,
      name: `${item.name} (Copy)`,
      tags: item.tags ? [...item.tags] : undefined,
      priceVariants: item.priceVariants
        ? item.priceVariants.map((v) => ({ ...v }))
        : undefined,
    };

    const idx = menu.items.findIndex((i) => i.id === item.id);
    const nextItems = [...menu.items];
    nextItems.splice(idx + 1, 0, cloned);
    await saveMenuToServer(menu.categories, nextItems, `Duplicated "${item.name}"`);
  };

  const handleDeleteItem = async () => {
    if (!confirmDeleteItem) return;
    const nextItems = menu.items.filter((i) => i.id !== confirmDeleteItem.id);
    const ok = await saveMenuToServer(
      menu.categories,
      nextItems,
      `Removed "${confirmDeleteItem.name}"`
    );
    if (ok) {
      setConfirmDeleteItem(null);
    }
  };

  const handleMoveItem = async (item: MenuItem, direction: -1 | 1) => {
    const sameCategoryIndices = menu.items
      .map((entry, idx) => (entry.category === item.category ? idx : -1))
      .filter((idx) => idx !== -1);

    const posInCat = sameCategoryIndices.findIndex(
      (idx) => menu.items[idx].id === item.id
    );
    const targetPosInCat = posInCat + direction;
    if (targetPosInCat < 0 || targetPosInCat >= sameCategoryIndices.length) return;

    const indexA = sameCategoryIndices[posInCat];
    const indexB = sameCategoryIndices[targetPosInCat];
    const nextItems = [...menu.items];
    const temp = nextItems[indexA];
    nextItems[indexA] = nextItems[indexB];
    nextItems[indexB] = temp;

    await saveMenuToServer(menu.categories, nextItems, 'Item order updated');
  };

  const handleUploadImageFile = async (file: File) => {
    setUploadError(null);

    if (file.size === 0) {
      setUploadError('The selected file is empty.');
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
      setUploadError(
        `Image size must be 1 MB or less (selected file is ${sizeMb} MB).`
      );
      return;
    }

    setUploadingImage(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        body,
      });
      const data = (await res.json()) as { url?: string; error?: string };

      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok || !data.url) {
        setUploadError(data.error || 'Failed to upload image.');
        return;
      }

      setFormState((prev) => ({ ...prev, image: data.url! }));
      setImageGallery((prev) =>
        prev ? { ...prev, uploaded: [data.url!, ...prev.uploaded] } : prev
      );
      showToast('success', 'Image uploaded (<= 1 MB)');
    } catch {
      setUploadError('Network error while uploading image.');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const openImagePicker = async () => {
    setIsImagePickerOpen(true);
    if (imageGallery) return;

    setLoadingImages(true);
    try {
      const res = await fetch('/api/admin/images', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { uploaded: string[]; library: string[] };
        setImageGallery(data);
      }
    } finally {
      setLoadingImages(false);
    }
  };

  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanName = formState.name.trim();
    if (!cleanName) {
      setFormError('Dish name is required.');
      return;
    }
    if (!formState.category) {
      setFormError('Please choose a category.');
      return;
    }

    let numericPrice = 0;
    let priceDisplay: string | undefined;
    let priceVariants: PriceVariant[] | undefined;
    let isSeasonalPrice = false;

    if (formState.pricingMode === 'seasonal') {
      isSeasonalPrice = true;
      numericPrice = 0;
      priceDisplay = formState.priceDisplay.trim() || 'Seasonal Price';
    } else if (formState.pricingMode === 'variants') {
      const cleanVariants: PriceVariant[] = formState.priceVariants
        .map((v) => ({
          label: v.label.trim(),
          price: Number(v.price),
        }))
        .filter((v) => v.label.length > 0 && Number.isFinite(v.price) && v.price >= 0);

      if (cleanVariants.length === 0) {
        setFormError('Add at least one valid portion variant with a price.');
        return;
      }
      priceVariants = cleanVariants;
      numericPrice = Number(cleanVariants[0].price);
      priceDisplay =
        formState.priceDisplay.trim() ||
        cleanVariants.map((v) => `₹${v.price}`).join(' / ');
    } else {
      const parsed = Number(formState.price);
      if (!Number.isFinite(parsed) || parsed < 0) {
        setFormError('Please enter a valid non-negative price.');
        return;
      }
      numericPrice = parsed;
      if (formState.priceDisplay.trim()) {
        priceDisplay = formState.priceDisplay.trim();
      }
    }

    const existingIds = new Set(menu.items.map((i) => i.id));
    let itemId = editingItemId ?? '';
    if (!itemId) {
      const baseSlug = slugify(`${formState.category}-${cleanName}`) || `dish-${Date.now()}`;
      itemId = baseSlug;
      let counter = 2;
      while (existingIds.has(itemId)) {
        itemId = `${baseSlug}-${counter}`;
        counter += 1;
      }
    }

    const tags = formState.tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const updatedItem: MenuItem = {
      id: itemId,
      name: cleanName,
      category: formState.category,
      price: numericPrice,
      description: formState.description.trim(),
      isVeg: formState.isVeg,
    };

    if (priceDisplay) updatedItem.priceDisplay = priceDisplay;
    if (priceVariants) updatedItem.priceVariants = priceVariants;
    if (isSeasonalPrice) updatedItem.isSeasonalPrice = true;
    if (formState.image.trim()) updatedItem.image = formState.image.trim();
    if (tags.length > 0) updatedItem.tags = tags;
    if (formState.portion.trim()) updatedItem.portion = formState.portion.trim();
    if (formState.specialOffer.trim()) updatedItem.specialOffer = formState.specialOffer.trim();
    if (formState.isParcelOnly) updatedItem.isParcelOnly = true;
    if (formState.subCategory) updatedItem.subCategory = formState.subCategory;

    const nextItems = editingItemId
      ? menu.items.map((item) => (item.id === editingItemId ? updatedItem : item))
      : [...menu.items, updatedItem];

    const ok = await saveMenuToServer(
      menu.categories,
      nextItems,
      editingItemId ? `Updated "${cleanName}"` : `Added "${cleanName}"`
    );

    if (ok) {
      setIsDishModalOpen(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCategoryError(null);
    const cleanName = newCategoryName.trim();
    if (!cleanName) {
      setCategoryError('Category name is required.');
      return;
    }

    const existingIds = new Set(menu.categories.map((c) => c.id));
    const baseSlug = slugify(cleanName.replace(/^\d+\.\s*/, '')) || `cat-${Date.now()}`;
    let nextId = baseSlug;
    let counter = 2;
    while (existingIds.has(nextId)) {
      nextId = `${baseSlug}-${counter}`;
      counter += 1;
    }

    const nextCategories = [
      ...editableCategories,
      { id: nextId, name: cleanName },
    ];
    const ok = await saveMenuToServer(
      nextCategories,
      menu.items,
      `Added category "${cleanName}"`
    );
    if (ok) {
      setNewCategoryName('');
    }
  };

  const handleRenameCategory = async (catId: string, nextName: string) => {
    const clean = nextName.trim();
    if (!clean) return;
    const nextCategories = editableCategories.map((c) =>
      c.id === catId ? { ...c, name: clean } : c
    );
    await saveMenuToServer(nextCategories, menu.items, 'Category renamed');
  };

  const handleMoveCategory = async (catId: string, direction: -1 | 1) => {
    const idx = editableCategories.findIndex((c) => c.id === catId);
    const target = idx + direction;
    if (idx === -1 || target < 0 || target >= editableCategories.length) return;
    const nextCategories = [...editableCategories];
    const temp = nextCategories[idx];
    nextCategories[idx] = nextCategories[target];
    nextCategories[target] = temp;
    await saveMenuToServer(nextCategories, menu.items, 'Category order updated');
  };

  const handleDeleteCategory = async (cat: MenuCategory) => {
    setCategoryError(null);
    const usedCount = menu.items.filter((i) => i.category === cat.id).length;
    if (usedCount > 0) {
      setCategoryError(
        `Cannot delete "${cat.name}" while ${usedCount} dish(es) belong to it. Move or delete those dishes first.`
      );
      return;
    }
    const nextCategories = editableCategories.filter((c) => c.id !== cat.id);
    if (nextCategories.length === 0) {
      setCategoryError('At least one category must remain.');
      return;
    }
    await saveMenuToServer(
      nextCategories,
      menu.items,
      `Deleted category "${cat.name}"`
    );
  };

  const handleResetDefault = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/menu', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset' }),
      });
      const data = (await res.json()) as MenuData & { error?: string };
      if (!res.ok) {
        showToast('error', data.error || 'Failed to reset menu.');
        return;
      }
      setMenu({ categories: data.categories, items: data.items });
      setConfirmResetOpen(false);
      showToast('success', 'Menu reset to default 22 categories & 159 items');
    } catch {
      showToast('error', 'Network error while resetting menu.');
    } finally {
      setSaving(false);
    }
  };

  const filteredItems = useMemo(() => {
    return menu.items.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (selectedDiet === 'veg' && !item.isVeg) return false;
      if (selectedDiet === 'non-veg' && item.isVeg) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = item.name.toLowerCase().includes(q);
        const matchesDesc = item.description.toLowerCase().includes(q);
        const matchesTag = item.tags?.some((t) => t.toLowerCase().includes(q));
        if (!matchesName && !matchesDesc && !matchesTag) return false;
      }
      return true;
    });
  }, [menu.items, selectedCategory, selectedDiet, searchQuery]);

  const stats = useMemo(() => {
    const veg = menu.items.filter((i) => i.isVeg).length;
    return {
      categories: editableCategories.length,
      items: menu.items.length,
      veg,
      nonVeg: menu.items.length - veg,
    };
  }, [editableCategories.length, menu.items]);

  const filteredGalleryImages = useMemo(() => {
    if (!imageGallery) return { uploaded: [], library: [] };
    const q = imageSearch.trim().toLowerCase();
    if (!q) return imageGallery;
    return {
      uploaded: imageGallery.uploaded.filter((u) => u.toLowerCase().includes(q)),
      library: imageGallery.library.filter((u) => u.toLowerCase().includes(q)),
    };
  }, [imageGallery, imageSearch]);

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#f8efdc] text-[#1a1a1a] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl border border-[#1a1a1a]/15 shadow-2xl overflow-hidden">
          <div className="bg-[#de2b2b] text-[#f8efdc] px-8 py-7 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h1
              className="text-2xl font-bold tracking-tight"
              style={{ fontFamily: "var(--font-playfair), 'Playfair Display', Georgia, serif" }}
            >
              Adipozhi Menu Admin
            </h1>
            <p className="text-xs text-[#f8efdc]/85">
              Sign in to manage categories, dishes, prices, and photos
            </p>
          </div>

          <form onSubmit={handleLogin} className="p-7 space-y-4">
            {loginError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#1a1a1a]/70 mb-1.5">
                Admin ID
              </label>
              <input
                type="text"
                inputMode="email"
                required
                autoComplete="username"
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
                placeholder="Enter admin ID"
                className="w-full px-4 py-2.5 rounded-xl border border-[#1a1a1a]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#de2b2b]/40"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#1a1a1a]/70 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full pl-4 pr-10 py-2.5 rounded-xl border border-[#1a1a1a]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#de2b2b]/40"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#1a1a1a]/50 hover:text-[#1a1a1a] cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-3 bg-[#de2b2b] hover:bg-[#b81d1d] disabled:opacity-60 text-[#f8efdc] font-bold text-xs uppercase tracking-widest rounded-xl shadow-md transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              {loggingIn && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loggingIn ? 'Signing In...' : 'Sign In'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8efdc] text-[#1a1a1a] pb-16">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-30 bg-[#1a0407] text-[#f8efdc] border-b border-white/15 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1
                className="text-xl sm:text-2xl font-bold tracking-tight"
                style={{ fontFamily: "var(--font-playfair), 'Playfair Display', Georgia, serif" }}
              >
                Adipozhi Menu Manager
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] font-semibold text-[#f8efdc]/90">
                Signed in as {username}
              </span>
              {saving && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-200 text-[11px] font-semibold">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Saving...
                </span>
              )}
            </div>
            <p className="text-xs text-[#f8efdc]/70 mt-0.5">
              Add, edit, or remove menu items and upload dish photos (max 1 MB per image)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/menus/regular"
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>View Live Menu</span>
            </a>

            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Default</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="px-3.5 py-2 rounded-xl bg-[#de2b2b] hover:bg-[#b81d1d] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl p-4 border border-[#1a1a1a]/10 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#1a1a1a]/50">
              Categories
            </span>
            <div className="text-2xl font-black text-[#de2b2b] mt-1">{stats.categories}</div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-[#1a1a1a]/10 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#1a1a1a]/50">
              Total Items
            </span>
            <div className="text-2xl font-black text-[#1a1a1a] mt-1">{stats.items}</div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-[#1a1a1a]/10 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Pure Veg
            </span>
            <div className="text-2xl font-black text-emerald-700 mt-1">{stats.veg}</div>
          </div>
          <div className="bg-white rounded-2xl p-4 border border-[#1a1a1a]/10 shadow-xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#de2b2b]">
              Non-Veg
            </span>
            <div className="text-2xl font-black text-[#de2b2b] mt-1">{stats.nonVeg}</div>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="bg-white rounded-2xl p-4 border border-[#1a1a1a]/10 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#1a1a1a]/45" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search dishes, descriptions, tags..."
                className="w-full pl-10 pr-8 py-2 rounded-xl border border-[#1a1a1a]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#de2b2b]/30"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#1a1a1a]/50 hover:text-[#1a1a1a] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3.5 py-2 rounded-xl border border-[#1a1a1a]/15 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#de2b2b]/30"
            >
              <option value="all">All Categories ({stats.items})</option>
              {editableCategories.map((cat) => {
                const count = menu.items.filter((i) => i.category === cat.id).length;
                return (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({count})
                  </option>
                );
              })}
            </select>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#f8efdc]">
              {(['all', 'veg', 'non-veg'] as const).map((diet) => (
                <button
                  key={diet}
                  type="button"
                  onClick={() => setSelectedDiet(diet)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer transition-colors ${
                    selectedDiet === diet
                      ? 'bg-[#de2b2b] text-[#f8efdc]'
                      : 'text-[#1a1a1a]/70 hover:text-[#1a1a1a]'
                  }`}
                >
                  {diet === 'non-veg' ? 'Non-Veg' : diet}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCategoryError(null);
                setIsCategoryModalOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl border border-[#1a1a1a]/20 bg-white hover:bg-[#f8efdc] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FolderKanban className="w-4 h-4 text-[#de2b2b]" />
              <span>Categories</span>
            </button>

            <button
              type="button"
              onClick={openAddDishModal}
              className="px-5 py-2.5 rounded-xl bg-[#de2b2b] hover:bg-[#b81d1d] text-[#f8efdc] text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Dish</span>
            </button>
          </div>
        </div>

        {/* Category-grouped Items */}
        {filteredItems.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-[#1a1a1a]/10">
            <Utensils className="w-10 h-10 text-[#de2b2b]/40 mx-auto mb-3" />
            <h2 className="text-lg font-bold">No matching dishes found</h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1">
              Adjust your filters or add a new dish to this category.
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {editableCategories.map((cat) => {
              const catItems = filteredItems.filter((i) => i.category === cat.id);
              if (catItems.length === 0) return null;

              return (
                <section
                  key={cat.id}
                  className="bg-white rounded-3xl border border-[#1a1a1a]/10 shadow-sm overflow-hidden"
                >
                  <div className="px-5 py-3.5 bg-[#fdfaf4] border-b border-[#1a1a1a]/10 flex items-center justify-between">
                    <h2
                      className="text-lg sm:text-xl font-bold text-[#1a1a1a]"
                      style={{ fontFamily: "var(--font-playfair), 'Playfair Display', Georgia, serif" }}
                    >
                      {cat.name}
                    </h2>
                    <span className="px-3 py-1 rounded-full bg-[#de2b2b]/10 text-[#de2b2b] text-xs font-bold">
                      {catItems.length} items
                    </span>
                  </div>

                  <div className="divide-y divide-[#1a1a1a]/10">
                    {catItems.map((item, idx) => (
                      <div
                        key={item.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#f8efdc]/35 transition-colors"
                      >
                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                          <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#f8efdc] border border-[#1a1a1a]/10 shrink-0 flex items-center justify-center">
                            {item.image ? (
                              <img
                                src={item.image}
                                alt={item.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Utensils className="w-6 h-6 text-[#1a1a1a]/25" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`w-3.5 h-3.5 border-2 rounded-sm flex items-center justify-center shrink-0 ${
                                  item.isVeg ? 'border-green-600' : 'border-red-600'
                                }`}
                                title={item.isVeg ? 'Veg' : 'Non-Veg'}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    item.isVeg ? 'bg-green-600' : 'bg-red-600'
                                  }`}
                                />
                              </span>
                              <h3 className="font-bold text-base text-[#1a1a1a]">
                                {item.name}
                              </h3>
                              {item.portion && (
                                <span className="text-xs font-semibold text-[#de2b2b]">
                                  ({item.portion})
                                </span>
                              )}
                              {item.isParcelOnly && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold uppercase">
                                  Only Parcel
                                </span>
                              )}
                              {item.specialOffer && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                  {item.specialOffer}
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-[#1a1a1a]/70 line-clamp-2">
                              {item.description || 'No description'}
                            </p>

                            {item.tags && item.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {item.tags.map((tag, tIdx) => (
                                  <span
                                    key={tIdx}
                                    className="px-2 py-0.5 rounded-md bg-[#1a1a1a]/5 text-[10px] font-semibold text-[#1a1a1a]/70"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className="text-right pr-2">
                            <div className="text-base font-black text-[#de2b2b]">
                              {formatPriceLabel(item)}
                            </div>
                            {item.priceVariants && item.priceVariants.length > 0 && (
                              <div className="text-[10px] text-[#1a1a1a]/55">
                                {item.priceVariants
                                  .map((v) => `${v.label}: ₹${v.price}`)
                                  .join(' · ')}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            {!searchQuery && selectedDiet === 'all' && (
                              <>
                                <button
                                  type="button"
                                  disabled={idx === 0 || saving}
                                  onClick={() => handleMoveItem(item, -1)}
                                  className="p-2 rounded-lg hover:bg-[#1a1a1a]/10 disabled:opacity-30 cursor-pointer"
                                  title="Move up"
                                >
                                  <ArrowUp className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === catItems.length - 1 || saving}
                                  onClick={() => handleMoveItem(item, 1)}
                                  className="p-2 rounded-lg hover:bg-[#1a1a1a]/10 disabled:opacity-30 cursor-pointer"
                                  title="Move down"
                                >
                                  <ArrowDown className="w-4 h-4" />
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => openEditDishModal(item)}
                              className="p-2 rounded-lg bg-[#f8efdc] hover:bg-[#de2b2b] hover:text-[#f8efdc] transition-colors cursor-pointer"
                              title="Edit dish"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDuplicateItem(item)}
                              className="p-2 rounded-lg bg-[#1a1a1a]/5 hover:bg-[#1a1a1a]/15 transition-colors cursor-pointer"
                              title="Duplicate dish"
                            >
                              <Copy className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setConfirmDeleteItem(item)}
                              className="p-2 rounded-lg bg-red-50 text-red-700 hover:bg-red-600 hover:text-white transition-colors cursor-pointer"
                              title="Delete dish"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </main>

      {/* Add / Edit Dish Modal */}
      {isDishModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-[#1a1a1a]/15 overflow-hidden my-4 max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 bg-[#fdfaf4] border-b border-[#1a1a1a]/10 flex items-center justify-between shrink-0">
              <h2
                className="text-xl font-bold"
                style={{ fontFamily: "var(--font-playfair), 'Playfair Display', Georgia, serif" }}
              >
                {editingItemId ? 'Edit Dish' : 'Add New Dish'}
              </h2>
              <button
                type="button"
                onClick={() => setIsDishModalOpen(false)}
                className="p-2 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveDish}
              className="flex-1 overflow-y-auto p-6 space-y-5"
            >
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-[#1a1a1a]/70 mb-1">
                    Dish Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.name}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="e.g. Chicken Dum Biriyani"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#1a1a1a]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#de2b2b]/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-[#1a1a1a]/70 mb-1">
                    Category *
                  </label>
                  <select
                    required
                    value={formState.category}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, category: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#1a1a1a]/20 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#de2b2b]/30"
                  >
                    {editableCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Pricing Section */}
              <div className="p-4 rounded-2xl bg-[#f8efdc]/60 border border-[#1a1a1a]/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase text-[#1a1a1a]/70">
                    Pricing Type
                  </span>
                  <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-[#1a1a1a]/10">
                    {(
                      [
                        { id: 'single', label: 'Fixed Price' },
                        { id: 'variants', label: 'Portion Variants' },
                        { id: 'seasonal', label: 'Seasonal Price' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() =>
                          setFormState((prev) => ({
                            ...prev,
                            pricingMode: mode.id,
                          }))
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                          formState.pricingMode === mode.id
                            ? 'bg-[#de2b2b] text-[#f8efdc]'
                            : 'text-[#1a1a1a]/70 hover:text-[#1a1a1a]'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                </div>

                {formState.pricingMode === 'single' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-[#1a1a1a]/70 mb-1">
                        Price (₹) *
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={formState.price}
                        onChange={(e) =>
                          setFormState((prev) => ({ ...prev, price: e.target.value }))
                        }
                        placeholder="e.g. 220"
                        className="w-full px-3 py-2 rounded-xl border border-[#1a1a1a]/20 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#1a1a1a]/70 mb-1">
                        Custom Price Text (optional)
                      </label>
                      <input
                        type="text"
                        value={formState.priceDisplay}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            priceDisplay: e.target.value,
                          }))
                        }
                        placeholder="Auto ₹220 if empty"
                        className="w-full px-3 py-2 rounded-xl border border-[#1a1a1a]/20 bg-white text-sm"
                      />
                    </div>
                  </div>
                )}

                {formState.pricingMode === 'variants' && (
                  <div className="space-y-2.5">
                    {formState.priceVariants.map((variant, vIdx) => (
                      <div key={vIdx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={variant.label}
                          onChange={(e) =>
                            setFormState((prev) => {
                              const next = [...prev.priceVariants];
                              next[vIdx] = { ...next[vIdx], label: e.target.value };
                              return { ...prev, priceVariants: next };
                            })
                          }
                          placeholder="Label (e.g. Half (H))"
                          className="flex-1 px-3 py-2 rounded-xl border border-[#1a1a1a]/20 bg-white text-xs"
                        />
                        <input
                          type="number"
                          min="0"
                          value={variant.price}
                          onChange={(e) =>
                            setFormState((prev) => {
                              const next = [...prev.priceVariants];
                              next[vIdx] = { ...next[vIdx], price: e.target.value };
                              return { ...prev, priceVariants: next };
                            })
                          }
                          placeholder="Price (₹)"
                          className="w-28 px-3 py-2 rounded-xl border border-[#1a1a1a]/20 bg-white text-xs"
                        />
                        <button
                          type="button"
                          disabled={formState.priceVariants.length <= 1}
                          onClick={() =>
                            setFormState((prev) => ({
                              ...prev,
                              priceVariants: prev.priceVariants.filter(
                                (_, idx) => idx !== vIdx
                              ),
                            }))
                          }
                          className="p-2 rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((prev) => ({
                            ...prev,
                            priceVariants: [
                              ...prev.priceVariants,
                              { label: '', price: '' },
                            ],
                          }))
                        }
                        className="text-xs font-bold text-[#de2b2b] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Portion Option</span>
                      </button>
                      <input
                        type="text"
                        value={formState.priceDisplay}
                        onChange={(e) =>
                          setFormState((prev) => ({
                            ...prev,
                            priceDisplay: e.target.value,
                          }))
                        }
                        placeholder="Display text (auto e.g. ₹260 / ₹500)"
                        className="w-56 px-3 py-1.5 rounded-xl border border-[#1a1a1a]/20 bg-white text-xs"
                      />
                    </div>
                  </div>
                )}

                {formState.pricingMode === 'seasonal' && (
                  <p className="text-xs text-[#1a1a1a]/70">
                    This dish will display <strong>Seasonal Price</strong> instead of a fixed amount.
                  </p>
                )}
              </div>

              {/* Dietary & Options */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase text-[#1a1a1a]/70 mb-1">
                    Dietary Type
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFormState((prev) => ({ ...prev, isVeg: true }))
                      }
                      className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        formState.isVeg
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white text-[#1a1a1a]/70 border-[#1a1a1a]/20'
                      }`}
                    >
                      Pure Veg
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFormState((prev) => ({ ...prev, isVeg: false }))
                      }
                      className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        !formState.isVeg
                          ? 'bg-[#de2b2b] text-white border-[#de2b2b]'
                          : 'bg-white text-[#1a1a1a]/70 border-[#1a1a1a]/20'
                      }`}
                    >
                      Non-Veg
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-[#1a1a1a]/70 mb-1">
                    Sub-Category Badge
                  </label>
                  <select
                    value={formState.subCategory}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        subCategory: e.target.value as '' | 'Veg' | 'Non-Veg',
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#1a1a1a]/20 text-sm bg-white"
                  >
                    <option value="">None</option>
                    <option value="Veg">Veg</option>
                    <option value="Non-Veg">Non-Veg</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-[#1a1a1a]/70 mb-1">
                    Portion (optional)
                  </label>
                  <input
                    type="text"
                    value={formState.portion}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, portion: e.target.value }))
                    }
                    placeholder="e.g. 2 Pcs, 1 Pc"
                    className="w-full px-3 py-2 rounded-xl border border-[#1a1a1a]/20 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label className="block text-xs font-bold uppercase text-[#1a1a1a]/70 mb-1">
                    Special Offer (optional)
                  </label>
                  <input
                    type="text"
                    value={formState.specialOffer}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        specialOffer: e.target.value,
                      }))
                    }
                    placeholder="e.g. 1/4 KG Chicken 65 FREE"
                    className="w-full px-3 py-2 rounded-xl border border-[#1a1a1a]/20 text-sm"
                  />
                </div>

                <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-[#1a1a1a]/15 bg-[#f8efdc]/40 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.isParcelOnly}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        isParcelOnly: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-[#de2b2b]"
                  />
                  <span className="text-xs font-bold text-[#1a1a1a]">
                    Mark as Only Parcel
                  </span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#1a1a1a]/70 mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={formState.tagsText}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, tagsText: e.target.value }))
                  }
                  placeholder="e.g. Bestseller, Chef Pick, Spicy"
                  className="w-full px-3.5 py-2 rounded-xl border border-[#1a1a1a]/20 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-[#1a1a1a]/70 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={formState.description}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  placeholder="Short appetizing dish description..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#1a1a1a]/20 text-sm"
                />
              </div>

              {/* Image Upload (Max 1 MB) & Library Picker */}
              <div className="p-4 rounded-2xl border border-[#1a1a1a]/15 bg-[#fdfaf4] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold uppercase text-[#1a1a1a]/70 block">
                      Dish Image
                    </span>
                    <span className="text-[11px] text-[#1a1a1a]/55">
                      Max upload size: <strong>1 MB</strong> (JPG, PNG, WebP, GIF, AVIF)
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void handleUploadImageFile(file);
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-[#de2b2b] hover:bg-[#b81d1d] disabled:opacity-60 text-[#f8efdc] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      {uploadingImage ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{uploadingImage ? 'Uploading...' : 'Upload Image (<= 1 MB)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={openImagePicker}
                      className="px-3.5 py-2 rounded-xl border border-[#1a1a1a]/20 bg-white hover:bg-[#f8efdc] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#de2b2b]" />
                      <span>Use Old / Gallery Image</span>
                    </button>
                  </div>
                </div>

                {uploadError && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{uploadError}</span>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <div className="w-20 h-20 rounded-xl overflow-hidden bg-white border border-[#1a1a1a]/15 shrink-0 flex items-center justify-center">
                    {formState.image ? (
                      <img
                        src={formState.image}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-6 h-6 text-[#1a1a1a]/25" />
                    )}
                  </div>

                  <div className="flex-1 space-y-1.5">
                    <input
                      type="text"
                      value={formState.image}
                      onChange={(e) =>
                        setFormState((prev) => ({ ...prev, image: e.target.value }))
                      }
                      placeholder="/adipoo rest/... or /api/uploads/..."
                      className="w-full px-3 py-2 rounded-xl border border-[#1a1a1a]/20 bg-white text-xs"
                    />
                    {formState.image && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((prev) => ({ ...prev, image: '' }))
                        }
                        className="text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                      >
                        Remove image
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-[#1a1a1a]/10">
                <button
                  type="button"
                  onClick={() => setIsDishModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-[#1a1a1a]/20 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 rounded-xl bg-[#de2b2b] hover:bg-[#b81d1d] disabled:opacity-60 text-[#f8efdc] text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-md cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingItemId ? 'Save Changes' : 'Add Dish'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Existing & Uploaded Images Picker Modal */}
      {isImagePickerOpen && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-[#1a1a1a]/15 overflow-hidden max-h-[88vh] flex flex-col">
            <div className="px-6 py-4 bg-[#fdfaf4] border-b border-[#1a1a1a]/10 flex items-center justify-between gap-4">
              <div>
                <h3
                  className="text-lg font-bold"
                  style={{ fontFamily: "var(--font-playfair), 'Playfair Display', Georgia, serif" }}
                >
                  Select Existing or Uploaded Image
                </h3>
                <p className="text-xs text-[#1a1a1a]/60">
                  Reuse any existing menu image or previously uploaded dish photo
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsImagePickerOpen(false)}
                className="p-2 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-[#1a1a1a]/10">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#1a1a1a]/45" />
                <input
                  type="text"
                  value={imageSearch}
                  onChange={(e) => setImageSearch(e.target.value)}
                  placeholder="Filter images by dish or folder name (e.g. Biryani, Shawarma, Tikka, Juice)..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#1a1a1a]/15 text-sm"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {loadingImages ? (
                <div className="py-12 text-center text-sm text-[#1a1a1a]/60 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading images...</span>
                </div>
              ) : (
                <>
                  {filteredGalleryImages.uploaded.length > 0 && (
                    <div className="space-y-3">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#de2b2b]">
                        Uploaded Images ({filteredGalleryImages.uploaded.length})
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
                        {filteredGalleryImages.uploaded.map((imgUrl) => (
                          <button
                            key={imgUrl}
                            type="button"
                            onClick={() => {
                              setFormState((prev) => ({ ...prev, image: imgUrl }));
                              setIsImagePickerOpen(false);
                            }}
                            className="group rounded-xl overflow-hidden border border-[#1a1a1a]/15 hover:border-[#de2b2b] bg-[#f8efdc]/40 text-left cursor-pointer"
                          >
                            <div className="aspect-square overflow-hidden">
                              <img
                                src={imgUrl}
                                alt={imgUrl}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            </div>
                            <div className="p-1.5 text-[10px] truncate text-[#1a1a1a]/75">
                              {imgUrl.split('/').pop()}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#1a1a1a]/70">
                      Existing Menu Image Library ({filteredGalleryImages.library.length})
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
                      {filteredGalleryImages.library.map((imgUrl) => (
                        <button
                          key={imgUrl}
                          type="button"
                          onClick={() => {
                            setFormState((prev) => ({ ...prev, image: imgUrl }));
                            setIsImagePickerOpen(false);
                          }}
                          className="group rounded-xl overflow-hidden border border-[#1a1a1a]/15 hover:border-[#de2b2b] bg-[#f8efdc]/40 text-left cursor-pointer"
                        >
                          <div className="aspect-square overflow-hidden">
                            <img
                              src={imgUrl}
                              alt={imgUrl}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          </div>
                          <div className="p-1.5 text-[10px] truncate text-[#1a1a1a]/75">
                            {imgUrl.split('/').pop()}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Category Manager Modal */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-[#1a1a1a]/15 overflow-hidden max-h-[88vh] flex flex-col">
            <div className="px-6 py-4 bg-[#fdfaf4] border-b border-[#1a1a1a]/10 flex items-center justify-between">
              <h2
                className="text-xl font-bold"
                style={{ fontFamily: "var(--font-playfair), 'Playfair Display', Georgia, serif" }}
              >
                Manage Categories
              </h2>
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="p-2 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 border-b border-[#1a1a1a]/10 space-y-3">
              <form onSubmit={handleAddCategory} className="flex gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="New category name (e.g. 23. Combos)"
                  className="flex-1 px-3.5 py-2 rounded-xl border border-[#1a1a1a]/20 text-sm"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-[#de2b2b] text-[#f8efdc] text-xs font-bold uppercase cursor-pointer"
                >
                  Add
                </button>
              </form>
              {categoryError && (
                <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
                  {categoryError}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#1a1a1a]/10 px-5">
              {editableCategories.map((cat, idx) => {
                const count = menu.items.filter((i) => i.category === cat.id).length;
                return (
                  <CategoryRow
                    key={cat.id}
                    cat={cat}
                    count={count}
                    isFirst={idx === 0}
                    isLast={idx === editableCategories.length - 1}
                    saving={saving}
                    onRename={(nextName) => void handleRenameCategory(cat.id, nextName)}
                    onMove={(dir) => void handleMoveCategory(cat.id, dir)}
                    onDelete={() => void handleDeleteCategory(cat)}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Delete Item Confirmation */}
      {confirmDeleteItem && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold">Delete Dish?</h3>
            <p className="text-xs text-[#1a1a1a]/75 leading-relaxed">
              Are you sure you want to remove <strong>{confirmDeleteItem.name}</strong> from the live menu?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="px-4 py-2 rounded-xl border border-[#1a1a1a]/20 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleDeleteItem}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Confirmation */}
      {confirmResetOpen && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-3xl p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold">Reset to Default Menu?</h3>
            <p className="text-xs text-[#1a1a1a]/75 leading-relaxed">
              This will restore the default 22 categories and 159 menu items. Any custom category or item edits will be replaced.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#1a1a1a]/20 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleResetDefault}
                className="px-4 py-2 rounded-xl bg-[#de2b2b] text-white text-xs font-bold cursor-pointer"
              >
                Reset Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notice */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-[70] px-4 py-3 rounded-2xl shadow-xl text-xs font-bold flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-[#1a1a1a] text-[#f8efdc]'
              : 'bg-red-700 text-white'
          }`}
        >
          {toast.type === 'success' ? (
            <Check className="w-4 h-4 text-emerald-400" />
          ) : (
            <AlertCircle className="w-4 h-4" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
};

interface CategoryRowProps {
  cat: MenuCategory;
  count: number;
  isFirst: boolean;
  isLast: boolean;
  saving: boolean;
  onRename: (nextName: string) => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}

const CategoryRow: React.FC<CategoryRowProps> = ({
  cat,
  count,
  isFirst,
  isLast,
  saving,
  onRename,
  onMove,
  onDelete,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(cat.name);

  return (
    <div className="py-3 flex items-center justify-between gap-2">
      {editing ? (
        <div className="flex-1 flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="flex-1 px-3 py-1.5 rounded-lg border border-[#1a1a1a]/20 text-sm"
          />
          <button
            type="button"
            onClick={() => {
              onRename(draft);
              setEditing(false);
            }}
            className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
          >
            <Check className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(cat.name);
              setEditing(false);
            }}
            className="p-1.5 rounded-lg bg-black/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold truncate">{cat.name}</div>
          <div className="text-[11px] text-[#1a1a1a]/55">
            {count} items · id: {cat.id}
          </div>
        </div>
      )}

      {!editing && (
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={isFirst || saving}
            onClick={() => onMove(-1)}
            className="p-1.5 rounded-lg hover:bg-black/10 disabled:opacity-30 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={isLast || saving}
            onClick={() => onMove(1)}
            className="p-1.5 rounded-lg hover:bg-black/10 disabled:opacity-30 cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(cat.name);
              setEditing(true);
            }}
            className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
