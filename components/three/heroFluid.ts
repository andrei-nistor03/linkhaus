"use client";

import * as THREE from "three";

// A small stable-fluids simulation (Stam's method: advect, add vorticity,
// project to keep it incompressible) over the hero's canvas. The mouse
// pushes the water and leaves dye along its path, only while it moves; the
// dye is carried off with the flow, curls into eddies and fades. heroLens
// reads the dye as the reveal mask, so moving the mouse feels like running a
// hand through water: the opening drags, swirls and closes up behind it, and
// holding still lets it close completely.

const baseVertex = `
  uniform vec2 texelSize;
  varying vec2 vUv;
  varying vec2 vL;
  varying vec2 vR;
  varying vec2 vT;
  varying vec2 vB;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    vL = vUv - vec2(texelSize.x, 0.0);
    vR = vUv + vec2(texelSize.x, 0.0);
    vT = vUv + vec2(0.0, texelSize.y);
    vB = vUv - vec2(0.0, texelSize.y);
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const header = `
  precision highp float;
  varying vec2 vUv;
  varying vec2 vL;
  varying vec2 vR;
  varying vec2 vT;
  varying vec2 vB;
`;

// Adds a Gaussian band of `color` along the path from `from` to `point`
// (uv), so a fast move leaves an unbroken wake however few frames it spans;
// in "max" mode it tops the field up to it instead, so the wake stays even
// however often it's painted over.
const splatShader = `${header}
  uniform sampler2D uTarget;
  uniform float aspect;
  uniform vec3 color;
  uniform vec2 point;
  uniform vec2 from;
  uniform float radius;
  uniform float useMax;
  void main() {
    vec2 p = vUv - point;
    p.x *= aspect;
    vec2 path = from - point;
    path.x *= aspect;
    p -= path * clamp(dot(p, path) / max(dot(path, path), 1e-8), 0.0, 1.0);
    vec3 splat = exp(-dot(p, p) / radius) * color;
    vec3 base = texture2D(uTarget, vUv).xyz;
    gl_FragColor = vec4(mix(base + splat, max(base, splat), useMax), 1.0);
  }
`;

const advectionShader = `${header}
  uniform sampler2D uVelocity;
  uniform sampler2D uSource;
  uniform vec2 velocityTexel;
  uniform float dt;
  uniform float dissipation;
  void main() {
    vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * velocityTexel;
    gl_FragColor = texture2D(uSource, coord) / (1.0 + dissipation * dt);
  }
`;

const divergenceShader = `${header}
  uniform sampler2D uVelocity;
  void main() {
    float L = texture2D(uVelocity, vL).x;
    float R = texture2D(uVelocity, vR).x;
    float T = texture2D(uVelocity, vT).y;
    float B = texture2D(uVelocity, vB).y;
    vec2 C = texture2D(uVelocity, vUv).xy;
    if (vL.x < 0.0) L = -C.x;
    if (vR.x > 1.0) R = -C.x;
    if (vT.y > 1.0) T = -C.y;
    if (vB.y < 0.0) B = -C.y;
    gl_FragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
  }
`;

const curlShader = `${header}
  uniform sampler2D uVelocity;
  void main() {
    float L = texture2D(uVelocity, vL).y;
    float R = texture2D(uVelocity, vR).y;
    float T = texture2D(uVelocity, vT).x;
    float B = texture2D(uVelocity, vB).x;
    gl_FragColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
  }
`;

// Vorticity confinement: feeds the eddies back so they don't smear away.
const vorticityShader = `${header}
  uniform sampler2D uVelocity;
  uniform sampler2D uCurl;
  uniform float curl;
  uniform float dt;
  void main() {
    float L = texture2D(uCurl, vL).x;
    float R = texture2D(uCurl, vR).x;
    float T = texture2D(uCurl, vT).x;
    float B = texture2D(uCurl, vB).x;
    float C = texture2D(uCurl, vUv).x;
    vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
    force /= length(force) + 0.0001;
    force *= curl * C;
    force.y *= -1.0;
    vec2 velocity = texture2D(uVelocity, vUv).xy + force * dt;
    gl_FragColor = vec4(clamp(velocity, -1000.0, 1000.0), 0.0, 1.0);
  }
`;

const pressureShader = `${header}
  uniform sampler2D uPressure;
  uniform sampler2D uDivergence;
  void main() {
    float L = texture2D(uPressure, vL).x;
    float R = texture2D(uPressure, vR).x;
    float T = texture2D(uPressure, vT).x;
    float B = texture2D(uPressure, vB).x;
    float divergence = texture2D(uDivergence, vUv).x;
    gl_FragColor = vec4((L + R + B + T - divergence) * 0.25, 0.0, 0.0, 1.0);
  }
`;

const gradientShader = `${header}
  uniform sampler2D uPressure;
  uniform sampler2D uVelocity;
  void main() {
    float L = texture2D(uPressure, vL).x;
    float R = texture2D(uPressure, vR).x;
    float T = texture2D(uPressure, vT).x;
    float B = texture2D(uPressure, vB).x;
    vec2 velocity = texture2D(uVelocity, vUv).xy - vec2(R - L, T - B);
    gl_FragColor = vec4(velocity, 0.0, 1.0);
  }
`;

const scaleShader = `${header}
  uniform sampler2D uSource;
  uniform float value;
  void main() {
    gl_FragColor = texture2D(uSource, vUv) * value;
  }
`;

// Grid sizes, on the canvas's shorter side, and steps of the pressure solve;
// lighter on phones and tablets, where the coarser grid settles in fewer.
const QUALITY = { sim: 128, dye: 512, pressureIterations: 20 };
const QUALITY_LIGHT = { sim: 64, dye: 256, pressureIterations: 12 };
const PRESSURE_KEEP = 0.8;
// How fast the flow and the dye die down (per second), and how strongly
// eddies are kept alive.
const VELOCITY_DISSIPATION = 2;
const DYE_DISSIPATION = 0.7;
const DYE_DISSIPATION_CLOSING = 4;
const CURL = 8;
// How much of the hand's speed the water picks up where it passes (speed,
// not distance per frame, so it feels the same at any frame rate); the
// fastest it's pushed (grid cells per second); and the width of the push
// next to the wake's.
const SPLAT_FORCE = 0.5;
const SPLAT_FORCE_MAX = 150;
const FORCE_RADIUS_SHARE = 0.6;
// Dye along the middle of the wake; past 0.5 the glass shows, so the wake's
// edge (where it drops to 0.5) sits about one radius out.
const DYE_AMOUNT = 1.3;

type Target = THREE.WebGLRenderTarget;

class DoubleTarget {
  read: Target;
  write: Target;
  constructor(make: () => Target) {
    this.read = make();
    this.write = make();
  }
  swap() {
    [this.read, this.write] = [this.write, this.read];
  }
  setSize(w: number, h: number) {
    this.read.setSize(w, h);
    this.write.setSize(w, h);
  }
  dispose() {
    this.read.dispose();
    this.write.dispose();
  }
}

export type FluidInput = {
  // Pointer, in the canvas's uv (origin bottom left), and how far it moved
  // since the last step.
  x: number;
  y: number;
  dx: number;
  dy: number;
  // Whether the pointer is over the canvas, topping up the dye.
  active: boolean;
  // Half-width of the wake, as a share of the canvas's height.
  radius: number;
  // 0–1: narrows the wake as the hero scrolls away.
  strength: number;
  // No push, no swirls: the wake just follows and fades.
  still: boolean;
};

// The simulation draws into half-float textures; a few older devices can't.
export function fluidSupported(renderer: THREE.WebGLRenderer) {
  return (
    renderer.capabilities.isWebGL2 &&
    (renderer.extensions.has("EXT_color_buffer_float") ||
      renderer.extensions.has("EXT_color_buffer_half_float"))
  );
}

export class HeroFluid {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private velocity: DoubleTarget;
  private dye: DoubleTarget;
  private pressure: DoubleTarget;
  private divergence: Target;
  private curl: Target;
  private materials: Record<string, THREE.ShaderMaterial>;
  private simTexel = new THREE.Vector2();
  private dyeTexel = new THREE.Vector2();
  private aspect = 1;
  private quality: typeof QUALITY;
  // Reused every step, so the frame loop allocates nothing.
  private force = new THREE.Vector3();
  private dyeColor = new THREE.Vector3();
  private point = new THREE.Vector2();
  private from = new THREE.Vector2();

  constructor(renderer: THREE.WebGLRenderer, light = false) {
    this.renderer = renderer;
    this.quality = light ? QUALITY_LIGHT : QUALITY;
    const make = () =>
      new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
        depthBuffer: false,
        stencilBuffer: false,
      });
    this.velocity = new DoubleTarget(make);
    this.dye = new DoubleTarget(make);
    this.pressure = new DoubleTarget(make);
    this.divergence = make();
    this.curl = make();

    const material = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({
        vertexShader: baseVertex,
        fragmentShader,
        uniforms: { texelSize: { value: new THREE.Vector2() }, ...uniforms },
        depthTest: false,
        depthWrite: false,
      });
    const tex = () => ({ value: null as THREE.Texture | null });
    this.materials = {
      splat: material(splatShader, {
        uTarget: tex(),
        aspect: { value: 1 },
        color: { value: new THREE.Vector3() },
        point: { value: new THREE.Vector2() },
        from: { value: new THREE.Vector2() },
        radius: { value: 0.01 },
        useMax: { value: 0 },
      }),
      advection: material(advectionShader, {
        uVelocity: tex(),
        uSource: tex(),
        velocityTexel: { value: new THREE.Vector2() },
        dt: { value: 0 },
        dissipation: { value: 0 },
      }),
      divergence: material(divergenceShader, { uVelocity: tex() }),
      curl: material(curlShader, { uVelocity: tex() }),
      vorticity: material(vorticityShader, {
        uVelocity: tex(),
        uCurl: tex(),
        curl: { value: CURL },
        dt: { value: 0 },
      }),
      pressure: material(pressureShader, { uPressure: tex(), uDivergence: tex() }),
      gradient: material(gradientShader, { uPressure: tex(), uVelocity: tex() }),
      scale: material(scaleShader, { uSource: tex(), value: { value: 0 } }),
    };

    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.materials.splat);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  get mask() {
    return this.dye.read.texture;
  }

  // The canvas's size, in CSS px.
  setSize(width: number, height: number) {
    this.aspect = width / Math.max(1, height);
    const grid = (resolution: number) => {
      const short = Math.min(width, height) || 1;
      return [
        Math.max(1, Math.round((width / short) * resolution)),
        Math.max(1, Math.round((height / short) * resolution)),
      ] as const;
    };
    const [sw, sh] = grid(this.quality.sim);
    const [dw, dh] = grid(this.quality.dye);
    this.velocity.setSize(sw, sh);
    this.pressure.setSize(sw, sh);
    this.divergence.setSize(sw, sh);
    this.curl.setSize(sw, sh);
    this.dye.setSize(dw, dh);
    this.simTexel.set(1 / sw, 1 / sh);
    this.dyeTexel.set(1 / dw, 1 / dh);
    this.clear();
  }

  clear() {
    const previous = this.renderer.getRenderTarget();
    const color = this.renderer.getClearColor(new THREE.Color());
    const alpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 0);
    for (const target of [
      this.velocity.read,
      this.velocity.write,
      this.dye.read,
      this.dye.write,
      this.pressure.read,
      this.pressure.write,
    ]) {
      this.renderer.setRenderTarget(target);
      this.renderer.clear(true, false, false);
    }
    this.renderer.setClearColor(color, alpha);
    this.renderer.setRenderTarget(previous);
  }

  // Compiles every pass's shader up front (in the background where the
  // browser can), so the first stir doesn't stall on it.
  warmUp() {
    const materials = Object.values(this.materials);
    const objects = materials.map((material) => {
      const mesh = new THREE.Mesh(this.quad.geometry, material);
      mesh.frustumCulled = false;
      return mesh;
    });
    const group = new THREE.Group();
    group.add(...objects);
    return this.renderer.compileAsync(group, this.camera).catch(() => undefined);
  }

  private pass(name: string, target: Target, texel: THREE.Vector2, uniforms: Record<string, unknown>) {
    const material = this.materials[name];
    material.uniforms.texelSize.value.copy(texel);
    for (const key in uniforms) {
      const uniform = material.uniforms[key];
      const value = uniforms[key];
      // Vectors are copied into the uniform's own, so none are shared.
      if (value instanceof THREE.Vector2 || value instanceof THREE.Vector3) uniform.value.copy(value);
      else uniform.value = value;
    }
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  step(dt: number, input: FluidInput) {
    const previous = this.renderer.getRenderTarget();
    const autoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;
    const sim = this.simTexel;

    // The push: the mouse's movement, spread a little narrower than the wake.
    if (input.active && !input.still && (input.dx !== 0 || input.dy !== 0)) {
      const r = input.radius * FORCE_RADIUS_SHARE;
      // uv moved → grid cells per second, the velocity field's units.
      const push = (d: number, texel: number) =>
        THREE.MathUtils.clamp(
          (d / texel / Math.max(dt, 1e-3)) * SPLAT_FORCE,
          -SPLAT_FORCE_MAX,
          SPLAT_FORCE_MAX,
        );
      this.pass("splat", this.velocity.write, sim, {
        uTarget: this.velocity.read.texture,
        aspect: this.aspect,
        color: this.force.set(push(input.dx, sim.x), push(input.dy, sim.y), 0),
        point: this.point.set(input.x, input.y),
        from: this.from.set(input.x - input.dx, input.y - input.dy),
        radius: r * r,
        useMax: 0,
      });
      this.velocity.swap();
    }

    if (!input.still) {
      this.pass("curl", this.curl, sim, { uVelocity: this.velocity.read.texture });
      this.pass("vorticity", this.velocity.write, sim, {
        uVelocity: this.velocity.read.texture,
        uCurl: this.curl.texture,
        dt,
      });
      this.velocity.swap();
      this.pass("divergence", this.divergence, sim, { uVelocity: this.velocity.read.texture });
      this.pass("scale", this.pressure.write, sim, {
        uSource: this.pressure.read.texture,
        value: PRESSURE_KEEP,
      });
      this.pressure.swap();
      for (let i = 0; i < this.quality.pressureIterations; i++) {
        this.pass("pressure", this.pressure.write, sim, {
          uPressure: this.pressure.read.texture,
          uDivergence: this.divergence.texture,
        });
        this.pressure.swap();
      }
      this.pass("gradient", this.velocity.write, sim, {
        uPressure: this.pressure.read.texture,
        uVelocity: this.velocity.read.texture,
      });
      this.velocity.swap();
      this.pass("advection", this.velocity.write, sim, {
        uVelocity: this.velocity.read.texture,
        uSource: this.velocity.read.texture,
        velocityTexel: sim,
        dt,
        dissipation: VELOCITY_DISSIPATION,
      });
      this.velocity.swap();
    }

    // The dye rides the flow and fades, faster once the mouse has left.
    const stirring = input.active && input.strength > 0.001;
    this.pass("advection", this.dye.write, this.dyeTexel, {
      uVelocity: this.velocity.read.texture,
      uSource: this.dye.read.texture,
      velocityTexel: sim,
      dt,
      dissipation: stirring ? DYE_DISSIPATION : DYE_DISSIPATION_CLOSING,
    });
    this.dye.swap();

    // New dye along the path the mouse moved this step; none while it's still.
    if (stirring && (input.dx !== 0 || input.dy !== 0)) {
      const r = input.radius * input.strength;
      const amount = DYE_AMOUNT;
      this.pass("splat", this.dye.write, this.dyeTexel, {
        uTarget: this.dye.read.texture,
        aspect: this.aspect,
        color: this.dyeColor.setScalar(amount),
        point: this.point.set(input.x, input.y),
        from: this.from.set(input.x - input.dx, input.y - input.dy),
        // exp(-d²/σ²)·1.3 = 0.5 at d ≈ r.
        radius: (r * r) / Math.log(amount / 0.5),
        useMax: 1,
      });
      this.dye.swap();
    }

    this.renderer.autoClear = autoClear;
    this.renderer.setRenderTarget(previous);
  }

  dispose() {
    this.velocity.dispose();
    this.dye.dispose();
    this.pressure.dispose();
    this.divergence.dispose();
    this.curl.dispose();
    Object.values(this.materials).forEach((m) => m.dispose());
    this.quad.geometry.dispose();
  }
}
