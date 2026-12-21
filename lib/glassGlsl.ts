// The glass shared by every glass panel on the site: the Work section's
// panel (ContourField) and the WebGL panels (GlassCanvas: the service cards
// and the contact form, where the browser can't bend a backdrop itself).
// Its shape, its lens and its lighting; each panel supplies what's behind.

// In CSS px.
export const GLASS_RADIUS = 22;
// Width of the curved rim that catches the light: this on large screens,
// narrower on small ones (3% of the viewport's width in between).
export const GLASS_BEVEL = 42;
export const GLASS_BEVEL_MIN = 18;
// The lens, where what's behind gets bent, reaches much further in than the
// rim: this fraction of the way from the edge to the panel's middle (along
// its shorter side), never less than the rim.
export const GLASS_LENS_FRACTION = 0.8;
// How far past the edge the lens reaches for what it shows at the very edge,
// relative to the lens's width.
export const GLASS_REFRACTION = 0.9;
// Color fringing at the rim, in CSS px.
export const GLASS_DISPERSION = 8;
// Frosting: what's seen through the glass is blurred (Gaussian, this radius
// in CSS px).
export const GLASS_BLUR = 1.6;

export const glassBevel = (viewportWidth: number) =>
  Math.min(GLASS_BEVEL, Math.max(GLASS_BEVEL_MIN, viewportWidth * 0.03));

const f = (n: number) => n.toFixed(2);

export const glassGlsl = `
  const vec3 GLASS_PAPER = vec3(0.961, 0.953, 0.933);
  const vec3 GLASS_INK = vec3(0.051);
  const float GLASS_RADIUS = ${f(GLASS_RADIUS)};
  const float GLASS_REFRACTION = ${f(GLASS_REFRACTION)};
  const float GLASS_DISPERSION = ${f(GLASS_DISPERSION)};
  const float GLASS_BLUR = ${f(GLASS_BLUR)};

  struct Glass {
    // Signed distance to the rounded edge (negative inside), and its
    // opposite.
    float edge;
    float depth;
    // Outward direction of the nearest edge (diagonal around the corners).
    vec2 normal;
    // 1 at the very edge, 0 once past the curved rim (lighting only).
    float rim;
    // The lens: which way it bends, how wide it is, and how much it bends
    // here (1 at the edge, easing to 0 well inside the panel).
    vec2 lensNormal;
    float lensWidth;
    float bend;
  };

  // local: from the panel's middle, in CSS px.
  Glass glassShape(vec2 local, vec2 halfSize, float bevel) {
    Glass g;
    float radius = min(GLASS_RADIUS, min(halfSize.x, halfSize.y));
    vec2 q = abs(local) - halfSize + radius;
    g.edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
    g.depth = -g.edge;

    vec2 normal = max(q.x, q.y) > 0.0
      ? normalize(max(q, 0.0))
      : (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
    g.normal = normal * sign(local + 1e-4);

    g.rim = clamp(1.0 - g.depth / bevel, 0.0, 1.0);
    // Measured against the panel's shape rounded as much as the lens is
    // wide, so the bend turns smoothly around the corners instead of
    // creasing along their diagonals.
    g.lensWidth = max(bevel, min(halfSize.x, halfSize.y) * ${f(GLASS_LENS_FRACTION)});
    float lensRadius = min(g.lensWidth, min(halfSize.x, halfSize.y));
    vec2 lq = abs(local) - halfSize + lensRadius;
    float lensDepth = lensRadius - length(max(lq, 0.0));
    g.lensNormal = normalize(max(lq, 1e-4)) * sign(local + 1e-4);
    float lens = max(lq.x, lq.y) > 0.0 ? clamp(1.0 - lensDepth / g.lensWidth, 0.0, 1.0) : 0.0;
    g.bend = lens * lens;
    return g;
  }

  // The lens shows what lies beyond the edge, pulled inwards.
  vec2 glassSeen(vec2 screen, Glass g) {
    return screen + g.lensNormal * g.lensWidth * GLASS_REFRACTION * g.bend;
  }

  // How much the milky tint is weighted towards its top-left value.
  float glassDiagonal(vec2 uv) {
    return clamp((uv.x + uv.y) * 0.5, 0.0, 1.0);
  }

  // Light catching the curved rim, brightest where it faces the top left or
  // the bottom right, a fine bright line all the way around, and a faint
  // shade where the inner part of the rim curves away from the light.
  vec3 glassLight(vec3 color, Glass g) {
    vec2 light = normalize(vec2(-0.6, -0.8));
    float facing = abs(dot(g.normal, light));
    color += pow(g.rim, 5.0) * (0.35 + 0.65 * facing * facing) * 0.75;
    color += smoothstep(1.4, 0.0, g.depth) * 0.35;
    color -= smoothstep(0.0, 1.0, g.rim) * (1.0 - g.rim) * 0.05;
    return color;
  }
`;
