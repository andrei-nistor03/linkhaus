"use client";

// Written by Projects.tsx, read by the WebGL strip every frame.
export const galleryState = {
  // Pixels scrolled past the point where the stage sticks, and how long it
  // stays stuck. Negative before that range, larger than it afterwards, while
  // the stage itself is moving with the page.
  scroll: 0,
  // Where the last card lands in the center. The stage stays stuck a tail
  // longer (WORK_TAIL_VH), until stuckRange.
  scrollRange: 0,
  stuckRange: 0,
  // Card closest to the center of the strip.
  activeIndex: 0,
  hoveredIndex: -1,
  // The glass panel behind the project text, in CSS px relative to the stage
  // (x, y: top-left corner), and how far it has faded in. Placed by
  // Projects.tsx, drawn by the scene (ContourField).
  panel: { x: 0, y: 0, width: 0, height: 0, alpha: 0 },
  // How far (px) the project text, and its panel, have risen with the last
  // card as it leaves in the stuck tail, and how much is left of them (1..0).
  leave: { y: 0, alpha: 1 },
};
