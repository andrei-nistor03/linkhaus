// The projects section's two layouts. Stacked (cards above the text) for
// phones and tablets in either orientation; side by side for desktops, and
// for phones held sideways, which are too short to stack. The two queries are
// exact complements: SPLIT_QUERY drives Tailwind's `split:` variant (see
// tailwind.config.ts), STACKED_QUERY the scripts.
export const STACKED_QUERY =
  "(max-width: 639px), (min-height: 600px) and (max-width: 1023px), (min-height: 600px) and (max-width: 1366px) and (pointer: coarse)";
export const SPLIT_QUERY =
  "(min-width: 640px) and (max-height: 599px), (min-width: 1367px), (min-width: 1024px) and (pointer: fine), (min-width: 1024px) and (pointer: none)";
