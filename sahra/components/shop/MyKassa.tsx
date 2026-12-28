"use client";

import { Kassa, type KassaExpression } from "@/components/Kassa";
import { useShop } from "@/lib/shop/client";

/** Kassa wearing the outfit this player chose in the shop (same size either way). */
export function MyKassa(props: { mood?: KassaExpression; size?: number; label?: string; className?: string; animated?: boolean }) {
  const shop = useShop();
  return <Kassa {...props} outfit={shop?.equipped.outfit ?? null} />;
}
