# LINKHAUS

An Awwwards-tier portfolio site for LINKHAUS, a creative technology studio. Built as one continuous scroll composition — a reactive 3D hero, a WebGL project gallery, and motion-driven section transitions — rather than a stack of static pages.

**Live sections:** Hero, Projects, Services, Contact, and Footer, stitched together with a shared preloader, custom cursor, and cross-section transition system.

## Stack

- **Next.js 15** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS** for styling and design tokens
- **three.js** + **@react-three/fiber** + **@react-three/drei** for the 3D hero mark and the project gallery scene
- **GSAP** + **ScrollTrigger** for entrance choreography, scroll-driven motion, and hover interactions
- **Lenis** for smooth scroll, synced to GSAP's ticker so ScrollTrigger stays frame-accurate

## Getting started

```bash
npm install
npm run dev      # http://localhost:3000
npm run build && npm start   # production build
```

## Project structure

```
app/                    Next.js App Router entry (layout, page, globals.css)
components/
  layout/               Nav, Footer, Preloader, custom cursor, Lenis provider,
                         cross-section transition overlay
  sections/             Hero, Projects, Services, Contact — the five sections
                         composed together in app/page.tsx
  hero/                 HalftoneBackground — reactive 2D canvas dot field
  contact/              TransitionVeil — the blackout/blur handoff into Contact
  services/             ServiceCluster, ServicesBackdrop, service copy data
  footer/                Footer's backdrop, link, and wordmark pieces
  preloader/             Preloader's loading visual
  projects/              Project gallery content data
  three/                R3F scenes and materials: the hero mark, the bending
                        project card strip, the contact particle field,
                        shared lighting and pointer helpers
  ui/                   Small reusable primitives (magnetic button, wave label)
lib/                    Fonts, GSAP setup, Lenis hook, shared scroll/pointer/
                        gallery/contact state read by the R3F render loops,
                        media-query hooks
public/                 3D model + texture assets
```

## Notable technical decisions

- **Scroll and pointer state feeding the 3D scenes lives in plain objects** (`lib/scrollState.ts`, `lib/cursorState.ts`, `lib/galleryState.ts`, `lib/contactState.ts`), not React state. `useFrame` runs every tick; routing that through React re-renders would be wasteful. ScrollTrigger and pointer listeners write into these objects, and the R3F components read them directly.
- **The hero's halftone background is plain canvas 2D, not WebGL**, layered behind the R3F canvas via CSS stacking — cheap at this dot count and decoupled from the 3D camera. Its idle "terrain" comes from hand-rolled bilinear value noise rather than a periodic `sin/cos` field, so it never reads as a repeating checkerboard.
- **The hero's 3D mark** (`public/models/linkhaus_walls.glb`) is recentered onto its own bounding-box at runtime, since the source mesh's pivot isn't at its visual center.
- **The project showcase scrolls 1:1 with the page.** The cards are a WebGL strip on a sticky stage, flat in the middle and bent around a cylinder towards the top and bottom of the screen; slowly reshaping topographic contour lines sit flat behind it. The bend and the card sizes live in `lib/galleryLayout.ts`. The project text beside it is regular HTML.
- **Section-to-section handoffs (e.g. Services → Contact) use a dedicated transition veil** rather than relying on natural scroll continuity, so a heavier scene (like Contact's particle field) can mount/settle behind a blackout instead of popping in.
- **Heavy effects (shadows, environment reflections, cursor-reactive hover) are gated behind `!isTouch && !reducedMotion`.** Touch devices keep ambient animation but skip cursor-only interactions; reduced-motion users get static frames instead of continuous idle motion.
- **`@react-three/fiber` v9 requires React 19** — this project intentionally pins React 19, not 18, for that reason.

## Known caveats

- `npm audit` reports advisories against Next's bundled `postcss`/`sharp` (Next only fully clears these on the v16 line as of this writing). Neither is exploitable via this app's own code path; revisit on the next Next.js upgrade.
