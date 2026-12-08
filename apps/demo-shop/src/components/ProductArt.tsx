import {
  Backpack,
  Bed,
  BedDouble,
  Coffee,
  CookingPot,
  Flame,
  Flashlight,
  Footprints,
  GlassWater,
  Tent,
  Utensils,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import type { Product, ProductIcon } from '@/lib/catalog';

const ICONS: Record<ProductIcon, LucideIcon> = {
  coffee: Coffee,
  pot: CookingPot,
  flame: Flame,
  utensils: Utensils,
  tent: Tent,
  bed: BedDouble,
  blanket: Bed,
  pad: Wind,
  backpack: Backpack,
  flashlight: Flashlight,
  bottle: GlassWater,
  socks: Footprints,
};

/** Decorative product illustration (the product name is always shown next to it). */
export function ProductArt({ product, size = 'card' }: { product: Product; size?: 'card' | 'large' | 'thumb' }) {
  const Icon = ICONS[product.icon];
  return (
    <div className={`art art-${size}`} style={{ background: product.tone }} aria-hidden="true">
      <Icon strokeWidth={1.25} />
    </div>
  );
}
