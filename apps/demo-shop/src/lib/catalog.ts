// Catalogue of the fictional Pinecrest Supply Co.: 12 products in 3 categories.
export type ProductIcon =
  | 'coffee'
  | 'pot'
  | 'flame'
  | 'utensils'
  | 'tent'
  | 'bed'
  | 'blanket'
  | 'pad'
  | 'backpack'
  | 'flashlight'
  | 'bottle'
  | 'socks';

export interface Category {
  slug: string;
  name: string;
  blurb: string;
}

export interface Product {
  slug: string;
  name: string;
  category: string;
  /** Price in cents (USD). */
  price: number;
  summary: string;
  description: string;
  details: string[];
  icon: ProductIcon;
  /** Tile colour of the product illustration. */
  tone: string;
  featured?: boolean;
}

export const CATEGORIES: Category[] = [
  { slug: 'camp-kitchen', name: 'Camp Kitchen', blurb: 'Enamel, cast iron and coffee gear for slow mornings by the fire.' },
  { slug: 'shelter-sleep', name: 'Shelter & Sleep', blurb: 'Tents, bags and blankets for warm, dry nights.' },
  { slug: 'trail-essentials', name: 'Trail Essentials', blurb: 'Packs, light and layers for long days on the trail.' },
];

export const PRODUCTS: Product[] = [
  {
    slug: 'enamel-camp-mug',
    name: 'Enamel Camp Mug',
    category: 'camp-kitchen',
    price: 1400,
    summary: 'A 12 oz steel mug with a speckled enamel finish.',
    description:
      'Our best-selling mug is pressed from a single sheet of steel and coated in glossy speckled enamel. It handles campfire coffee, soup and the morning oatmeal, and it only gets better with a few chips.',
    details: ['Capacity 12 oz (350 ml)', 'Enamel-coated steel', 'Rolled stainless rim', 'Dishwasher safe'],
    icon: 'coffee',
    tone: '#dbe7e0',
    featured: true,
  },
  {
    slug: 'cast-iron-skillet',
    name: 'Cast Iron Skillet 10"',
    category: 'camp-kitchen',
    price: 4200,
    summary: 'Pre-seasoned 10 inch skillet for stove or coals.',
    description:
      'A heavy, pre-seasoned skillet that sears on a camp stove and bakes cornbread in the coals. Pour spouts on both sides and a helper handle make it easy to lift when full.',
    details: ['10 in (25 cm) cooking surface', 'Pre-seasoned with flaxseed oil', 'Weight 5.3 lb (2.4 kg)', 'Lifetime warranty'],
    icon: 'pot',
    tone: '#e6ded6',
  },
  {
    slug: 'pour-over-coffee-kit',
    name: 'Pour-Over Coffee Kit',
    category: 'camp-kitchen',
    price: 3600,
    summary: 'Collapsible dripper, 40 filters and a hand grinder.',
    description:
      'Good coffee without the weight. The silicone dripper folds flat, the ceramic burr grinder fits inside your mug, and 40 unbleached filters ride along in a waxed canvas pouch.',
    details: ['Collapsible silicone dripper', 'Ceramic burr hand grinder', '40 unbleached paper filters', 'Waxed canvas pouch'],
    icon: 'flame',
    tone: '#efe4d2',
  },
  {
    slug: 'folding-spork-set',
    name: 'Folding Spork Set (4)',
    category: 'camp-kitchen',
    price: 1200,
    summary: 'Four titanium sporks that fold to pocket size.',
    description:
      'Titanium sporks with a serrated fork edge and a deep spoon bowl. They fold to 4.5 inches and come in four colours so nobody mixes them up at camp.',
    details: ['Set of 4, assorted colours', 'Grade 1 titanium', 'Folded length 4.5 in (11 cm)', 'Weight 0.6 oz (17 g) each'],
    icon: 'utensils',
    tone: '#dfe3ea',
  },
  {
    slug: 'ridgeline-2-person-tent',
    name: 'Ridgeline 2-Person Tent',
    category: 'shelter-sleep',
    price: 28900,
    summary: 'Freestanding three-season tent with two doors.',
    description:
      'A roomy two-door tent that pitches in under five minutes. The full-coverage fly sheds wind and rain, and two vestibules keep boots and packs dry overnight.',
    details: ['Sleeps 2, floor 88 × 52 in', 'Packed weight 4 lb 2 oz (1.9 kg)', '2 doors, 2 vestibules', 'Aluminium poles, 3-season'],
    icon: 'tent',
    tone: '#dce6d3',
    featured: true,
  },
  {
    slug: 'down-sleeping-bag',
    name: 'Down Sleeping Bag 20°F',
    category: 'shelter-sleep',
    price: 21900,
    summary: '650-fill down mummy bag rated to 20°F (−7°C).',
    description:
      'A warm, packable mummy bag filled with responsibly sourced 650-fill down. A draft collar and a contoured hood hold in heat on cold shoulder-season nights.',
    details: ['Comfort rating 20°F (−7°C)', '650-fill RDS-certified down', 'Fits up to 6 ft (183 cm)', 'Compression sack included'],
    icon: 'bed',
    tone: '#d9e0ec',
    featured: true,
  },
  {
    slug: 'wool-camp-blanket',
    name: 'Wool Camp Blanket',
    category: 'shelter-sleep',
    price: 8900,
    summary: 'A heavy wool blanket woven in Oregon.',
    description:
      'Woven from 100% wool in a classic stripe, warm even when damp. Use it by the fire, on the tailgate or as an extra layer in the tent.',
    details: ['Size 66 × 80 in (168 × 203 cm)', '100% wool', 'Woven in Oregon', 'Dry clean or hand wash cold'],
    icon: 'blanket',
    tone: '#ecdcd6',
  },
  {
    slug: 'inflatable-sleeping-pad',
    name: 'Inflatable Sleeping Pad',
    category: 'shelter-sleep',
    price: 7900,
    summary: '3 inch insulated pad with a fast-flow valve.',
    description:
      'Three inches of insulated air between you and cold ground. The flat valve inflates in about twelve breaths and deflates in seconds.',
    details: ['72 × 21 × 3 in', 'R-value 4.2', 'Packed size 9 × 4 in', 'Repair kit included'],
    icon: 'pad',
    tone: '#e2e8dc',
  },
  {
    slug: 'canvas-daypack',
    name: 'Canvas Daypack 22L',
    category: 'trail-essentials',
    price: 6800,
    summary: 'Waxed canvas pack with leather trim.',
    description:
      'A 22 litre daypack in waxed cotton canvas with a padded laptop sleeve, two side pockets for bottles and a top pocket for the things you reach for most.',
    details: ['Volume 22 L', 'Waxed cotton canvas', 'Padded 15 in laptop sleeve', 'Water-resistant base'],
    icon: 'backpack',
    tone: '#e9e0cf',
    featured: true,
  },
  {
    slug: 'headlamp-350',
    name: 'Headlamp 350 lm',
    category: 'trail-essentials',
    price: 3400,
    summary: 'Rechargeable headlamp with a red night mode.',
    description:
      'A bright, light headlamp with spot and flood beams, a red mode that keeps your night vision, and a USB-C battery that lasts a long weekend.',
    details: ['350 lumens max', 'USB-C rechargeable', 'Red night mode', 'IPX4 water resistant'],
    icon: 'flashlight',
    tone: '#e5e5d8',
  },
  {
    slug: 'insulated-water-bottle',
    name: 'Insulated Water Bottle 32 oz',
    category: 'trail-essentials',
    price: 2900,
    summary: 'Keeps water cold for 24 hours.',
    description:
      'Double-wall vacuum insulation keeps drinks cold for a day or hot for twelve hours. The wide mouth fits ice cubes and a water filter.',
    details: ['Capacity 32 oz (946 ml)', 'Double-wall stainless steel', 'Cold 24 h, hot 12 h', 'Leak-proof lid'],
    icon: 'bottle',
    tone: '#d7e4e8',
  },
  {
    slug: 'merino-trail-socks',
    name: 'Merino Trail Socks (2 pack)',
    category: 'trail-essentials',
    price: 2400,
    summary: 'Cushioned merino socks for long miles.',
    description:
      'Mid-weight merino wool socks with a cushioned sole and a seamless toe. They stay warm when wet and don’t smell after day three.',
    details: ['2 pairs', '68% merino wool', 'Sizes S–XL', 'Machine washable'],
    icon: 'socks',
    tone: '#e7dde6',
  },
];

export function categoryBySlug(slug: string): Category | undefined {
  return CATEGORIES.find((c) => c.slug === slug);
}

export function productBySlug(slug: string): Product | undefined {
  return PRODUCTS.find((p) => p.slug === slug);
}

export function productsIn(category: string): Product[] {
  return PRODUCTS.filter((p) => p.category === category);
}

export function featuredProducts(): Product[] {
  return PRODUCTS.filter((p) => p.featured);
}

/** Case-insensitive search over names, summaries, descriptions and category names. */
export function searchProducts(query: string): Product[] {
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9°]/g, ''))
    .filter((t) => t.length > 1);
  if (!terms.length) return [];
  return PRODUCTS.filter((p) => {
    const haystack = `${p.name} ${p.summary} ${p.description} ${categoryBySlug(p.category)?.name ?? ''}`.toLowerCase();
    return terms.every((t) => haystack.includes(t) || haystack.includes(t.replace(/s$/, '')));
  });
}
