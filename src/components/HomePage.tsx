'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { HeroSection } from '@/components/HeroSection';
import { MenuCalloutSection } from '@/components/MenuCalloutSection';
import { DailyPleasuresSection } from '@/components/DailyPleasuresSection';
import { StatisticsSection } from '@/components/StatisticsSection';
import { CelebrationSection } from '@/components/CelebrationSection';
import { TheRestaurantSection } from '@/components/TheRestaurantSection';
import { WaitingForSection } from '@/components/WaitingForSection';
import { DualActionsSection } from '@/components/DualActionsSection';
import { useAppContext } from '@/components/AppShell';

export function HomePage({ categoryCount = 22 }: { categoryCount?: number }) {
  const { 
    openMenus, 
    openReservation, 
    openGoingTo, 
    openOrder, 
    openGiftCard,
    openPrivateRooms,
    navigateTo
  } = useAppContext();

  return (
    <>
      <HeroSection
        onOpenMenus={openMenus}
        onOpenReservation={openReservation}
        onOpenGoingTo={openGoingTo}
        onOpenOrder={openOrder}
        onOpenGiftCard={openGiftCard}
      />
      <MenuCalloutSection
        onOpenMenus={(categoryId?: string) => navigateTo(categoryId ? `/menus/regular?category=${categoryId}` : '/menus/regular')}
        categoryCount={categoryCount}
      />
      <DailyPleasuresSection
        onSelectPleasure={openOrder}
      />
      <StatisticsSection
        onOpenMenus={() => navigateTo('/menus/regular')}
        onOpenGoingTo={openGoingTo}
        categoryCount={categoryCount}
      />
      <CelebrationSection
        onOpenPrivateRooms={openPrivateRooms}
        onOpenReservation={openReservation}
      />

      <TheRestaurantSection
        onOpenReservation={openReservation}
      />
      <WaitingForSection
        onOpenReservation={openReservation}
      />
      <DualActionsSection
        onOpenOrder={openOrder}
        onOpenCatering={() => {
          navigateTo('/events');
          // Also scroll to top since we are navigating
          window.scrollTo(0, 0);
        }}
      />
    </>
  );
} 
