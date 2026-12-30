import React from 'react';

export const MenuCardSkeleton: React.FC = () => (
  <div className="bg-white rounded-2xl border border-[#1a1a1a]/10 shadow-sm overflow-hidden flex flex-col h-full">
    <div className="w-full h-28 sm:h-48 skeleton-shimmer shrink-0" />
    <div className="p-3 sm:p-5 flex-1 flex flex-col justify-between space-y-3">
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="h-3 w-20 rounded-full skeleton-shimmer" />
          <div className="h-3 w-14 rounded-full skeleton-shimmer" />
        </div>
        <div className="h-5 w-3/4 rounded-lg skeleton-shimmer" />
        <div className="space-y-1.5 pt-1">
          <div className="h-3 w-full rounded skeleton-shimmer" />
          <div className="h-3 w-5/6 rounded skeleton-shimmer" />
        </div>
      </div>
      <div className="pt-3 border-t border-[#1a1a1a]/10 space-y-1.5">
        <div className="h-2.5 w-10 rounded skeleton-shimmer" />
        <div className="h-6 w-16 rounded-lg skeleton-shimmer" />
      </div>
    </div>
  </div>
);

export const MenuCategorySkeleton: React.FC<{ cardCount?: number }> = ({
  cardCount = 4,
}) => (
  <div className="space-y-5">
    <div className="flex items-center justify-between pb-3 border-b border-[#f8efdc]/20">
      <div className="h-8 w-48 sm:w-64 rounded-xl bg-white/20 animate-pulse" />
      <div className="h-6 w-20 rounded-full bg-white/20 animate-pulse" />
    </div>
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
      {Array.from({ length: cardCount }).map((_, idx) => (
        <MenuCardSkeleton key={idx} />
      ))}
    </div>
  </div>
);

export const MenuPageSkeleton: React.FC = () => (
  <div className="min-h-screen bg-[#7a131a]">
    {/* Hero Skeleton */}
    <div className="bg-[#9b1c23] pt-12 pb-14 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-4">
        <div className="h-4 w-44 rounded-full bg-white/20 animate-pulse" />
        <div className="h-12 w-full max-w-2xl rounded-2xl bg-white/20 animate-pulse" />
        <div className="h-4 w-full max-w-xl rounded-full bg-white/15 animate-pulse" />
      </div>
    </div>

    {/* Filter Bar Skeleton */}
    <div className="bg-[#1a0407]/85 border-y border-white/15 py-4 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <div className="h-8 w-20 rounded-full bg-white/15 animate-pulse" />
            <div className="h-8 w-20 rounded-full bg-white/15 animate-pulse" />
            <div className="h-8 w-20 rounded-full bg-white/15 animate-pulse" />
          </div>
          <div className="h-9 w-72 rounded-full bg-white/15 animate-pulse" />
        </div>
        <div className="hidden md:flex flex-wrap gap-2 pt-2 border-t border-white/10">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className="h-7 w-28 rounded-full bg-white/10 animate-pulse"
            />
          ))}
        </div>
      </div>
    </div>

    {/* Cards Grid Skeleton */}
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-12">
      <MenuCategorySkeleton cardCount={4} />
      <MenuCategorySkeleton cardCount={4} />
    </div>
  </div>
);
