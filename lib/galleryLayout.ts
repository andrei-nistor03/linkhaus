import { PROJECT_META } from "@/components/projects/projectsData";

// Shared by Projects.tsx (section height, active project) and the WebGL strip
// (card placement). Keep it free of any three import, so the library stays in
// the lazily loaded scene chunk.

export const PROJECT_COUNT = PROJECT_META.length;

// Phones and tablets have no room for a text column next to the cards, so
// there the strip sits above the text (see lib/breakpoints.ts).
export { STACKED_QUERY as VERTICAL_QUERY } from "./breakpoints";

// The strip's column: its width on desktop (vw) and its height on phones
// (svh). Mirrored by the column's classes in Projects.tsx.
const COLUMN_VW = 50;
const MOBILE_COLUMN_SVH = 56;
// Stacked, the column gives up height when the project text below it needs
// the room (short phones, long descriptions): Projects.tsx measures the text
// and sets --stack-fit, the most the column can have. Set as --stack-col on
// the section, and used by the column, the text and the section's height.
export const STACKED_COLUMN_HEIGHT = `min(var(--svh) * ${MOBILE_COLUMN_SVH}, var(--stack-fit, 100000px))`;

const CARD_RATIO = 9 / 16;
const CARD_COLUMN_FRACTION = 0.88;
// Keeps a card's neighbours visible on very wide, short windows.
const CARD_MAX_HEIGHT_FRACTION = 0.62;
const CARD_GAP_FRACTION = 0.025;

export interface CardMetrics {
  width: number;
  height: number;
  // Distance between the centers of two neighbouring cards.
  pitch: number;
}

export function cardMetrics(columnWidth: number, columnHeight: number): CardMetrics {
  const width = Math.min(
    columnWidth * CARD_COLUMN_FRACTION,
    (columnHeight * CARD_MAX_HEIGHT_FRACTION) / CARD_RATIO,
  );
  const height = width * CARD_RATIO;
  return { width, height, pitch: height + width * CARD_GAP_FRACTION };
}

// The section's height in CSS, so it's right from the first paint: one screen
// for the sticky stage plus the scroll that takes the first card from just
// below the column to the last card sitting in its center.
const STRIP_PER_CARD_WIDTH = CARD_RATIO / 2 + (PROJECT_COUNT - 1) * (CARD_RATIO + CARD_GAP_FRACTION);
const cssCardWidth = (columnVw: number, columnHeight: string) =>
  `min(${columnVw * CARD_COLUMN_FRACTION}vw, ${columnHeight} * ${CARD_MAX_HEIGHT_FRACTION / CARD_RATIO})`;

// After the last card has landed in the center the stage stays stuck this
// much longer (in vh): the last card carries on up and away while the
// background flattens into the Services grid (ContourField), and only then
// does the stage leave.
export const WORK_TAIL_VH = 12;

export const SECTION_HEIGHT_DESKTOP = `calc(var(--vh) * ${150 + WORK_TAIL_VH} + ${cssCardWidth(COLUMN_VW, "var(--vh) * 100")} * ${STRIP_PER_CARD_WIDTH})`;
// Stacked (phones, tablets): extra scroll before the strip starts moving, so
// the first card comes in after the label has settled and the project text
// is already showing, instead of rising in along with the stage.
const STACKED_CARD_DELAY_VH = 40;
export const SECTION_HEIGHT_MOBILE = `calc(var(--vh) * ${100 + STACKED_CARD_DELAY_VH + WORK_TAIL_VH} + var(--stack-col) * 0.5 + ${cssCardWidth(100, "var(--stack-col)")} * ${STRIP_PER_CARD_WIDTH})`;

// How far card `i` sits below the column's center, in px along the strip. The
// last card lands exactly on the center at `scrollRange`, the tail
// (WORK_TAIL_VH) before the stage unsticks.
export function cardOffset(i: number, scroll: number, scrollRange: number, pitch: number) {
  return scrollRange - scroll - (PROJECT_COUNT - 1 - i) * pitch;
}

// Scroll position (relative to the section's top) that centers card `i`.
export function scrollForCard(i: number, scrollRange: number, pitch: number) {
  return scrollRange - (PROJECT_COUNT - 1 - i) * pitch;
}

// The bend: flat through the middle of the column, then wrapped backwards
// around a cylinder towards the top and bottom edges. All lengths are
// fractions of the column height, so it looks the same at every size.
const BEND_FLAT = 0.16;
const BEND_RADIUS = 0.52;
export const CAMERA_DISTANCE = 1.2;
// The background (the contour map, and the cards' shadows on it) lies this
// far behind the cards, as a fraction of the camera's distance. Seen through
// the camera it moves at BACKGROUND_PARALLAX times the cards' speed.
export const BACKGROUND_DEPTH = 1 / 3;
export const BACKGROUND_PARALLAX = 1 / (1 + BACKGROUND_DEPTH);
// Past this angle the strip carries on in a straight line. It's reached just
// outside the frame; curling further would bring cards back into view from
// behind the cylinder.
const BEND_MAX_ANGLE = 1;

export interface BendPoint {
  y: number;
  z: number;
  // 0 on the flat part, 1 where the bend is at its strongest.
  amount: number;
}

// Maps a distance along the strip (px from the column's center) to where that
// point ends up in 3D. Preserves length, so cards curve rather than stretch.
export function bendStrip(s: number, columnHeight: number, out: BendPoint) {
  const flat = BEND_FLAT * columnHeight;
  const radius = BEND_RADIUS * columnHeight;
  const over = Math.abs(s) - flat;
  if (over <= 0) {
    out.y = s;
    out.z = 0;
    out.amount = 0;
    return out;
  }
  const angle = Math.min(over / radius, BEND_MAX_ANGLE);
  const rest = over - angle * radius;
  const y = flat + radius * Math.sin(angle) + rest * Math.cos(angle);
  out.y = s < 0 ? -y : y;
  out.z = -(radius * (1 - Math.cos(angle)) + rest * Math.sin(angle));
  out.amount = angle / BEND_MAX_ANGLE;
  return out;
}

// How far from the column's center, along the strip, a point is when it
// first shows at the column's edge: the bend and the perspective pull the
// strip in, so that's a little further than half the column.
export function stripVisibleReach(columnHeight: number) {
  const point: BendPoint = { y: 0, z: 0, amount: 0 };
  const distance = columnHeight * CAMERA_DISTANCE;
  let lo = 0;
  let hi = columnHeight * 2;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    bendStrip(mid, columnHeight, point);
    if ((point.y * distance) / (distance - point.z) < columnHeight / 2) lo = mid;
    else hi = mid;
  }
  return lo;
}
