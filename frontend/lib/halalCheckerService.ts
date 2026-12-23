/**
 * Halal E-Number & Open Food Facts Barcode Checker (NO camera permission — Purdah compliant)
 *
 * Combines a curated offline E-number / ingredient Fiqh reference matrix with
 * live Open Food Facts API v2 lookups (`world.openfoodfacts.org/api/v2/product/{barcode}.json`).
 * Always displays a clear advisory disclaimer (manufacturers change sources; consult local scholars).
 */

export type HalalVerdict = 'halal' | 'mushbooh' | 'haram';

export interface HalalAdditiveRule {
  code: string;
  name: string;
  status: HalalVerdict;
  reason: string;
}

export const HALAL_ENUMBER_MATRIX: Record<string, HalalAdditiveRule> = {
  E100: { code: 'E100', name: 'Curcumin (Turmeric)', status: 'halal', reason: 'Plant-derived natural yellow color.' },
  E101: { code: 'E101', name: 'Riboflavin (Vitamin B2)', status: 'mushbooh', reason: 'May be plant/microbial or animal-derived.' },
  E120: { code: 'E120', name: 'Cochineal / Carmine', status: 'haram', reason: 'Derived from crushed insects (majority Hanafi/general ruling).' },
  E124: { code: 'E124', name: 'Ponceau 4R', status: 'halal', reason: 'Synthetic red coloring (no animal source).' },
  E150A: { code: 'E150a', name: 'Plain Caramel', status: 'halal', reason: 'Heated carbohydrate / sugar coloring.' },
  E150D: { code: 'E150d', name: 'Sulfite Ammonia Caramel', status: 'halal', reason: 'Plant-sugar derived caramel coloring (no alcohol in standard grade).' },
  E160A: { code: 'E160a', name: 'Beta-Carotene', status: 'halal', reason: 'Plant or synthetic pigment.' },
  E200: { code: 'E200', name: 'Sorbic Acid', status: 'halal', reason: 'Synthetic or berry-derived preservative.' },
  E211: { code: 'E211', name: 'Sodium Benzoate', status: 'halal', reason: 'Synthetic preservative.' },
  E250: { code: 'E250', name: 'Sodium Nitrite', status: 'halal', reason: 'Mineral preservative (check meat source separately).' },
  E270: { code: 'E270', name: 'Lactic Acid', status: 'halal', reason: 'Usually produced by plant carbohydrate fermentation.' },
  E300: { code: 'E300', name: 'Ascorbic Acid (Vitamin C)', status: 'halal', reason: 'Plant/synthetic antioxidant.' },
  E322: { code: 'E322', name: 'Lecithin', status: 'mushbooh', reason: 'Soy/sunflower is halal; verify if derived from animal sources.' },
  E330: { code: 'E330', name: 'Citric Acid', status: 'halal', reason: 'Derived from citrus/plant fermentation.' },
  E412: { code: 'E412', name: 'Guar Gum', status: 'halal', reason: 'Plant-based thickener.' },
  E415: { code: 'E415', name: 'Xanthan Gum', status: 'halal', reason: 'Microbial fermentation thickener.' },
  E422: { code: 'E422', name: 'Glycerol / Glycerin', status: 'mushbooh', reason: 'Plant-based is halal; animal fat source requires verification.' },
  E440: { code: 'E440', name: 'Pectin', status: 'halal', reason: 'Fruit-derived gelling agent.' },
  E441: { code: 'E441', name: 'Gelatin', status: 'mushbooh', reason: 'Halal ONLY if certified Halal beef/fish; haram if pork/non-halal animal.' },
  E471: { code: 'E471', name: 'Mono- & Diglycerides of Fatty Acids', status: 'mushbooh', reason: 'Can be vegetable oil or animal fat derived — check Halal symbol/label.' },
  E472E: { code: 'E472e', name: 'DATEM Emulsifier', status: 'mushbooh', reason: 'Fatty acids may be plant or animal derived.' },
  E476: { code: 'E476', name: 'Polyglycerol Polyricinoleate', status: 'mushbooh', reason: 'Castor oil + glycerol; check glycerol source.' },
  E481: { code: 'E481', name: 'Sodium Stearoyl Lactylate', status: 'mushbooh', reason: 'Stearic acid may be plant or animal derived.' },
  E500: { code: 'E500', name: 'Sodium Carbonates (Baking Soda)', status: 'halal', reason: 'Mineral leavening agent.' },
  E542: { code: 'E542', name: 'Bone Phosphate', status: 'haram', reason: 'Derived from animal bones unless confirmed Halal slaughtered.' },
  E621: { code: 'E621', name: 'Monosodium Glutamate (MSG)', status: 'halal', reason: 'Typically fermented from plant starches.' },
  E627: { code: 'E627', name: 'Disodium Guanylate', status: 'mushbooh', reason: 'May be fish, yeast, or animal meat derived.' },
  E631: { code: 'E631', name: 'Disodium Inosinate', status: 'mushbooh', reason: 'Often derived from meat/fish; check vegetarian/Halal label.' },
  E635: { code: 'E635', name: 'Disodium 5-Ribonucleotides', status: 'mushbooh', reason: 'Mix of E627 + E631; verify plant/yeast source.' },
  E901: { code: 'E901', name: 'Beeswax', status: 'halal', reason: 'Natural bee product (permissible).' },
  E904: { code: 'E904', name: 'Shellac', status: 'mushbooh', reason: 'Insect resin — scholars differ (check preferred madhhab).' },
  E920: { code: 'E920', name: 'L-Cysteine', status: 'mushbooh', reason: 'Halal if synthetic/plant fermented; haram if human/pork hair derived.' },
  E1510: { code: 'E1510', name: 'Ethanol / Ethyl Alcohol', status: 'haram', reason: 'Intoxicating alcohol additive.' },
};

const HARAM_KEYWORDS = [
  'pork',
  'lard',
  'bacon',
  'ham',
  'porcine',
  'swine',
  'carmine',
  'cochineal',
  'beer',
  'wine',
  'rum',
  'vodka',
  'whisky',
  'brandy',
  'ethanol',
  'alcohol',
];

const MUSHBOOH_KEYWORDS = [
  'gelatin',
  'gelatine',
  'rennet',
  'pepsin',
  'animal shortening',
  'tallow',
  'whey',
  'natural flavor',
  'natural flavour',
  'mono- and diglycerides',
  'l-cysteine',
  'glycerin',
  'glycerol',
  'vanilla extract',
];

export interface IngredientCheckResult {
  overall: HalalVerdict;
  matchedAdditives: HalalAdditiveRule[];
  flaggedTerms: Array<{ term: string; status: HalalVerdict }>;
}

export interface ProductLookupResult extends IngredientCheckResult {
  barcode: string;
  productName: string;
  brands: string;
  ingredientsText: string;
  isHalalLabeled: boolean;
  found: boolean;
}

export function normalizeENumber(input: string): string {
  return String(input || '')
    .trim()
    .toUpperCase()
    .replace(/^EN:/i, '')
    .replace(/[^A-Z0-9]/g, '');
}

export function lookupENumber(input: string): HalalAdditiveRule | null {
  const norm = normalizeENumber(input);
  if (!norm) return null;
  const key = norm.startsWith('E') ? norm : `E${norm}`;
  return HALAL_ENUMBER_MATRIX[key] || null;
}

export function searchENumbers(query: string): HalalAdditiveRule[] {
  const q = String(query || '').trim().toLowerCase();
  const all = Object.values(HALAL_ENUMBER_MATRIX);
  if (!q) return all;
  return all.filter(
    (r) =>
      r.code.toLowerCase().includes(q) ||
      r.name.toLowerCase().includes(q) ||
      r.reason.toLowerCase().includes(q)
  );
}

export function evaluateProductIngredients(
  ingredientsText: string,
  additiveTags: string[] = [],
  labelsTags: string[] = []
): IngredientCheckResult & { isHalalLabeled: boolean } {
  const lowerText = String(ingredientsText || '').toLowerCase();
  const matchedMap = new Map<string, HalalAdditiveRule>();
  const flaggedTerms: Array<{ term: string; status: HalalVerdict }> = [];

  for (const tag of additiveTags) {
    const rule = lookupENumber(tag);
    if (rule) matchedMap.set(rule.code, rule);
  }

  // Also scan raw ingredient text for E-numbers (e.g. "E471", "E 120")
  const inlineMatches = String(ingredientsText || '').match(/\bE\s?\d{3,4}[a-z]?\b/gi) || [];
  for (const m of inlineMatches) {
    const rule = lookupENumber(m);
    if (rule) matchedMap.set(rule.code, rule);
  }

  // Word-boundary matching prevents false positives on "graham", "chamomile", "durum", "crumb",
  // and excludes common non-alcoholic soft drinks (ginger beer, root beer, birch beer).
  const sanitizedForScan = lowerText
    .replace(/\b(?:ginger|root|birch|non[-\s]?alcoholic|alcohol[-\s]?free|zero[-\s]?alcohol)\s+(?:beer|wine)?\b/g, ' ');
  const hasWordMatch = (haystack: string, keyword: string): boolean => {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(haystack);
  };

  for (const kw of HARAM_KEYWORDS) {
    if (hasWordMatch(sanitizedForScan, kw)) {
      flaggedTerms.push({ term: kw, status: 'haram' });
    }
  }
  for (const kw of MUSHBOOH_KEYWORDS) {
    if (hasWordMatch(sanitizedForScan, kw)) {
      flaggedTerms.push({ term: kw, status: 'mushbooh' });
    }
  }

  const matchedAdditives = Array.from(matchedMap.values());
  const isHalalLabeled = labelsTags.some((l) => l.toLowerCase().includes('halal'));

  const hasHaram =
    matchedAdditives.some((a) => a.status === 'haram') ||
    flaggedTerms.some((t) => t.status === 'haram');
  const hasMushbooh =
    matchedAdditives.some((a) => a.status === 'mushbooh') ||
    flaggedTerms.some((t) => t.status === 'mushbooh');

  const hasAnyEvidence =
    lowerText.trim().length > 0 ||
    matchedAdditives.length > 0 ||
    flaggedTerms.length > 0 ||
    additiveTags.length > 0 ||
    labelsTags.length > 0;
  const overall: HalalVerdict = hasHaram
    ? 'haram'
    : !hasAnyEvidence
      ? 'mushbooh'
      : hasMushbooh && !isHalalLabeled
        ? 'mushbooh'
        : 'halal';
  return { overall, matchedAdditives, flaggedTerms, isHalalLabeled };
}

export async function lookupBarcodeOpenFoodFacts(rawBarcode: string): Promise<ProductLookupResult> {
  const barcode = String(rawBarcode || '').replace(/\D/g, '');
  if (barcode.length < 6 || barcode.length > 18) {
    throw new Error('Please enter a valid numeric barcode (6–18 digits).');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,brands,ingredients_text,additives_tags,labels_tags`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SUFFAH-App/1.0 (+https://suffah.nooreharam.com)',
      },
    });
    if (!res.ok) {
      throw new Error(`Open Food Facts returned HTTP ${res.status}`);
    }
    const json = await res.json();
    if (json?.status !== 1 || !json?.product) {
      return {
        barcode,
        productName: '',
        brands: '',
        ingredientsText: '',
        overall: 'mushbooh',
        matchedAdditives: [],
        flaggedTerms: [],
        isHalalLabeled: false,
        found: false,
      };
    }

    const p = json.product;
    const ingredientsText = String(p.ingredients_text || '').trim();
    const additiveTags = Array.isArray(p.additives_tags) ? p.additives_tags : [];
    const labelsTags = Array.isArray(p.labels_tags) ? p.labels_tags : [];
    const evaluation = evaluateProductIngredients(ingredientsText, additiveTags, labelsTags);

    return {
      barcode,
      productName: String(p.product_name || 'Unnamed Product').trim(),
      brands: String(p.brands || '').trim(),
      ingredientsText,
      found: true,
      ...evaluation,
    };
  } finally {
    clearTimeout(timer);
  }
}
