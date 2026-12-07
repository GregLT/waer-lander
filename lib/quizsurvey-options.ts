// Option lists shared by the survey page and the admin page, so labels never drift apart.
// k is the value stored in Supabase, label is what people see.
export interface Opt { k: string; label: string; hasText?: boolean; fixed?: boolean }

export const Q1_OPTS: Opt[] = [
  { k: 'find_me',  label: 'Find a fragrance for me' },
  { k: 'gift',     label: 'Looking for a gift' },
  { k: 'curious',  label: 'Just curious' },
  { k: 'compare',  label: 'Compare with what I wear now' },
  { k: 'instagram', label: 'Saw it on Instagram' },
  { k: 'tiktok',    label: 'Saw it on TikTok' },
  { k: 'discount', label: 'Wanted the discount' },
  { k: 'other',    label: 'Other', hasText: true, fixed: true },
]

export const Q_BRAND_OPTS: Opt[] = [
  { k: 'vial_rotate',  label: 'Fine fragrance in a travel vial you can refill and rotate' },
  { k: 'quiz_only',    label: 'A fragrance quiz to recommend scents' },
  { k: 'samples',      label: 'Fragrance samples to try before buying full size' },
  { k: 'subscription', label: 'A fragrance subscription service' },
  { k: 'not_sure',     label: 'Not sure', fixed: true },
]

export const Q4_OPTS: Opt[] = [
  { k: 'left',       label: 'Left straight away' },
  { k: 'browsed',    label: 'Browsed the site' },
  { k: 'saved',      label: 'Saved it for later' },
  { k: 'compared',   label: 'Compared other brands' },
  { k: 'shared',     label: 'Shared with someone' },
  { k: 'bought_else',label: 'Bought elsewhere' },
  { k: 'other',      label: 'Other', hasText: true, fixed: true },
]

export const Q5_OPTS: Opt[] = [
  { k: 'smell',    label: 'Cannot smell it first' },
  { k: 'price',    label: 'Price' },
  { k: 'vial',     label: 'Unsure about the vial format' },
  { k: 'brand',    label: 'Do not know the brand yet' },
  { k: 'results',  label: 'Did not trust the results' },
  { k: 'ready',    label: 'Not ready to buy' },
  { k: 'delivery', label: 'Delivery cost' },
  { k: 'noship',   label: 'You do not ship to me yet', hasText: true },
  { k: 'forgot',   label: 'Forgot' },
  { k: 'other',    label: 'Other', hasText: true, fixed: true },
]

export const Q6_OPTS: Opt[] = [
  { k: 'sample',   label: 'Free sample' },
  { k: 'price',    label: 'Lower entry price' },
  { k: 'guarantee',label: 'Money-back guarantee' },
  { k: 'reviews',  label: 'Reviews' },
  { k: 'detail',   label: 'More detail on my results' },
  { k: 'advice',   label: 'Advice from a real person' },
  { k: 'nothing',  label: 'Nothing would have', fixed: true },
]

export const Q8_OPTS: Opt[] = [
  { k: 'sephora',      label: 'Sephora' },
  { k: 'boots',        label: 'Boots' },
  { k: 'brand_sites',  label: 'Brand websites' },
  { k: 'tiktok_shop',  label: 'TikTok Shop' },
  { k: 'amazon',       label: 'Amazon' },
  { k: 'dept_stores',  label: 'Department stores' },
  { k: 'other',        label: 'Other', hasText: true, fixed: true },
]
