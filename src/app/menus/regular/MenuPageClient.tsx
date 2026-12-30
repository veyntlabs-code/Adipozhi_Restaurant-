'use client';

import React from 'react';
import { RegularMenuPage } from '@/pages-old/RegularMenuPage';
import { useAppContext } from '@/components/AppShell';
import { MenuPageSkeleton } from '@/components/MenuSkeleton';
import type { MenuItem } from '@/data/restaurantData';

interface MenuPageClientProps {
  initialCategories?: { id: string; name: string }[];
  initialItems?: MenuItem[];
}

export function MenuPageClient({
  initialCategories,
  initialItems,
}: MenuPageClientProps) {
  const { navigateTo, openOrder, openReservation, addToCart } = useAppContext();

  return (
    <React.Suspense fallback={<MenuPageSkeleton />}>
      <RegularMenuPage 
        onNavigate={navigateTo} 
        onOpenOrder={openOrder} 
        onOpenReservation={openReservation} 
        onAddToCart={addToCart}
        initialCategories={initialCategories}
        initialItems={initialItems}
      />
    </React.Suspense>
  );
}
