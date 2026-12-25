/**
 * Gravitas High-DPI Canvas Renderer
 * Velocity-mapped curated palettes (no purple-on-dark clichés), silk motion trails,
 * gravitational vector field overlay, trajectory preview, and crisp astrodynamics glyphs.
 */

export const PALETTES = {
  solar: {
    name: 'Solar',
    bg: '#090b0f',
    bgRgb: [9, 11, 15],
    stops: [
      [148, 52, 22],   // deep ember
      [226, 125, 36],  // molten copper
      [246, 184, 72],  // solar amber
      [255, 245, 224], // incandescent ivory
    ],
    attractor: '#f4a93b',
    repulsor: '#5ec4c8',
    vortex: '#e07a5f',
    swatch: ['#943416', '#f4a93b', '#fff5e0'],
  },
  biolum: {
    name: 'Abyssal',
    bg: '#070b0f',
    bgRgb: [7, 11, 15],
    stops: [
      [22, 82, 108],   // deep ocean
      [38, 158, 166],  // reef teal
      [122, 222, 214], // seafoam cyan
      [234, 252, 250], // frost white
    ],
    attractor: '#52d1c6',
    repulsor: '#f29f58',
    vortex: '#88e0d8',
    swatch: ['#16526c', '#52d1c6', '#eafcfa'],
  },
  thermal: {
    name: 'Thermal',
    bg: '#0b0a09',
    bgRgb: [11, 10, 9],
    stops: [
      [135, 44, 38],   // rust crimson
      [214, 92, 56],   // vermilion
      [238, 168, 104], // warm ochre
      [247, 238, 220], // parchment pearl
    ],
    attractor: '#e8784e',
    repulsor: '#73b3b8',
    vortex: '#f0b86e',
    swatch: ['#872c26', '#e8784e', '#f7eedc'],
  },
  silver: {
    name: 'Tungsten',
    bg: '#090a0c',
    bgRgb: [9, 10, 12],
    stops: [
      [78, 86, 98],    // graphite
      [142, 152, 164], // pewter
      [208, 214, 222], // brushed aluminum
      [250, 251, 252], // tungsten white
    ],
    attractor: '#e5e8ec',
    repulsor: '#e59f5c',
    vortex: '#9eb6c2',
    swatch: ['#4e5662', '#aeb7c2', '#fafbfc'],
  },
};

function samplePaletteColor(stops, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  const r = Math.round(a[0] + (b[0] - a[0]) * frac);
  const g = Math.round(a[1] + (b[1] - a[1]) * frac);
  const bl = Math.round(a[2] + (b[2] - a[2]) * frac);
  return `rgb(${r},${g},${bl})`;
}

export class PhysicsRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = 0;
    this.height = 0;

    this.paletteKey = 'solar';
    this.trailAlpha = 0.11; // Lower = longer trails (0.04 to 0.45)
    this.showField = false;
    this.showGlow = true;

    // Precompute a 64-entry LUT per palette for zero-allocation particle coloring
    this.colorLUT = [];
    this.buildLUT();
  }

  setPalette(key) {
    if (!PALETTES[key]) return;
    this.paletteKey = key;
    this.buildLUT();
    this.hardClear();
  }

  buildLUT() {
    const stops = PALETTES[this.paletteKey].stops;
    this.colorLUT = new Array(64);
    for (let i = 0; i < 64; i++) {
      this.colorLUT[i] = samplePaletteColor(stops, i / 63);
    }
  }

  resize(width, height) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.floor(width * this.dpr);
    this.canvas.height = Math.floor(height * this.dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.hardClear();
  }

  hardClear() {
    const pal = PALETTES[this.paletteKey];
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.fillStyle = pal.bg;
    this.ctx.fillRect(0, 0, this.width, this.height);
  }

  render(world, interactionState = {}) {
    const ctx = this.ctx;
    const pal = PALETTES[this.paletteKey];
    const [br, bg, bb] = pal.bgRgb;

    // 1. Fade previous frame for luminous motion trails
    // When paused, skip heavy fade so the frozen frame stays crystal clear
    ctx.globalCompositeOperation = 'source-over';
    if (!world.paused) {
      // Subtle extra dark pass avoids faint ghosting on very low trailAlpha
      const effectiveAlpha = Math.max(0.035, Math.min(0.65, this.trailAlpha));
      ctx.fillStyle = `rgba(${br}, ${bg}, ${bb}, ${effectiveAlpha})`;
      ctx.fillRect(0, 0, this.width, this.height);
    } else {
      ctx.fillStyle = `rgba(${br}, ${bg}, ${bb}, 0.28)`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // 2. Optional subtle gravitational vector field overlay
    if (this.showField && world.wells.length > 0) {
      this.drawVectorField(world);
    }

    // 3. Draw wall bounce flashes
    if (world.wallFlashes.length > 0) {
      this.drawWallFlashes(world, pal);
    }

    // 4. Draw shockwaves
    for (let i = 0; i < world.shockwaves.length; i++) {
      this.drawShockwave(world.shockwaves[i], pal);
    }

    // 5. Draw particles with additive bloom feel
    const particles = world.particles;
    const lut = this.colorLUT;
    ctx.lineCap = 'round';
    if (this.showGlow) {
      ctx.globalCompositeOperation = 'lighter';
    }

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const normSpeed = Math.min(1, p.speed / 9.2 + p.hueOffset);
      const idx = Math.max(0, Math.min(63, (normSpeed * 63) | 0));
      const color = lut[idx];

      const dx = p.x - p.px;
      const dy = p.y - p.py;
      const moveSq = dx * dx + dy * dy;

      if (moveSq > 0.6 && moveSq < 2500) {
        ctx.strokeStyle = color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.px, p.py);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.globalCompositeOperation = 'source-over';

    // 6. Draw emitters
    for (let i = 0; i < world.emitters.length; i++) {
      this.drawEmitter(world.emitters[i], pal, world.time);
    }

    // 7. Draw gravity wells (attractors, repulsors, vortices)
    for (let i = 0; i < world.wells.length; i++) {
      const well = world.wells[i];
      const isHovered = interactionState.hoveredWellId === well.id;
      const isDragged = interactionState.draggedWellId === well.id;
      this.drawWell(well, pal, world.time, isHovered, isDragged);
    }

    // 8. Draw active placement / slingshot overlays
    if (interactionState.slingshot) {
      this.drawSlingshotOverlay(interactionState.slingshot, pal);
    }
    if (interactionState.placingWell) {
      this.drawWellPreview(interactionState.placingWell, pal);
    }
  }

  drawVectorField(world) {
    const ctx = this.ctx;
    const spacing = 54;
    ctx.strokeStyle = 'rgba(235, 230, 218, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let x = spacing * 0.5; x < this.width; x += spacing) {
      for (let y = spacing * 0.5; y < this.height; y += spacing) {
        const { ax, ay } = world.sampleAcceleration(x, y);
        const mag = Math.hypot(ax, ay);
        if (mag < 0.004) continue;
        const len = Math.min(20, 4 + Math.log1p(mag * 42) * 5.2);
        const nx = ax / mag;
        const ny = ay / mag;
        const ex = x + nx * len;
        const ey = y + ny * len;

        ctx.moveTo(x, y);
        ctx.lineTo(ex, ey);

        // Minimal arrowhead
        const head = 3.2;
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - nx * head - ny * head * 0.65, ey - ny * head + nx * head * 0.65);
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - nx * head + ny * head * 0.65, ey - ny * head - nx * head * 0.65);
      }
    }
    ctx.stroke();
  }

  drawWallFlashes(world, pal) {
    const ctx = this.ctx;
    for (const f of world.wallFlashes) {
      const grad = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, 44);
      grad.addColorStop(0, `rgba(255, 240, 210, ${f.alpha * 0.42})`);
      grad.addColorStop(1, 'rgba(255, 240, 210, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 44, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawShockwave(sw, pal) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = pal.attractor;
    ctx.globalAlpha = sw.alpha * 0.72;
    ctx.lineWidth = 1.5 + sw.alpha * 2.5;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Inner echo ring
    if (sw.radius > 22) {
      ctx.globalAlpha = sw.alpha * 0.25;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius * 0.86, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawEmitter(e, pal, time) {
    const ctx = this.ctx;
    const angle = Math.atan2(e.vy, e.vx);
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(angle);

    // Subtle emitter nozzle chevron
    ctx.strokeStyle = 'rgba(240, 237, 230, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-8, -6);
    ctx.lineTo(6, 0);
    ctx.lineTo(-8, 6);
    ctx.stroke();

    const pulse = 0.5 + 0.5 * Math.sin(time * 0.12);
    ctx.fillStyle = pal.attractor;
    ctx.globalAlpha = 0.45 + pulse * 0.35;
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawWell(well, pal, time, isHovered, isDragged) {
    const ctx = this.ctx;
    const { x, y, radius, type } = well;
    const accent =
      type === 'repulsor'
        ? pal.repulsor
        : type === 'vortex'
        ? pal.vortex
        : pal.attractor;

    ctx.save();

    // Outer subtle gravitational potential halo
    const haloR = radius * (isHovered || isDragged ? 3.8 : 3.2);
    const halo = ctx.createRadialGradient(x, y, radius * 0.4, x, y, haloR);
    halo.addColorStop(0, `${accent}36`);
    halo.addColorStop(0.45, `${accent}12`);
    halo.addColorStop(1, `${accent}00`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Concentric scientific contour rings
    const pulse = Math.sin(time * 0.045 + well.id) * 1.4;
    ctx.strokeStyle = accent;
    ctx.globalAlpha = isHovered || isDragged ? 0.65 : 0.28;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, radius + 9 + pulse, 0, Math.PI * 2);
    ctx.stroke();

    // Vortex rotational arcs or Repulsor outward dashes
    if (type === 'vortex') {
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.25;
      const rot = time * 0.032;
      for (let k = 0; k < 3; k++) {
        const a0 = rot + (k * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(x, y, radius + 17, a0, a0 + 0.9);
        ctx.stroke();
      }
    } else if (type === 'repulsor') {
      ctx.globalAlpha = 0.48;
      ctx.lineWidth = 1.1;
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 + time * 0.006;
        const r1 = radius + 4;
        const r2 = radius + 11;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
        ctx.lineTo(x + Math.cos(a) * r2, y + Math.sin(a) * r2);
        ctx.stroke();
      }
    }

    // Core body (deep singularity center with crisp rim)
    ctx.globalAlpha = 1;
    ctx.fillStyle = type === 'repulsor' ? '#0e171b' : '#050608';
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.72, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = accent;
    ctx.lineWidth = isHovered || isDragged ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.72, 0, Math.PI * 2);
    ctx.stroke();

    // Inner pinpoint core
    ctx.fillStyle = '#fff9ee';
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2, radius * 0.16), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  drawSlingshotOverlay(sling, pal) {
    const ctx = this.ctx;
    const { startX, startY, curX, curY, trajectory, speed } = sling;

    ctx.save();

    // Predicted curved ballistic trajectory
    if (trajectory && trajectory.length > 1) {
      for (let i = 1; i < trajectory.length; i++) {
        const alpha = (1 - i / trajectory.length) * 0.72;
        ctx.fillStyle = `rgba(245, 240, 230, ${alpha})`;
        const r = Math.max(0.9, 2.2 * (1 - i / trajectory.length));
        ctx.beginPath();
        ctx.arc(trajectory[i].x, trajectory[i].y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Pull-back tether line
    ctx.strokeStyle = 'rgba(245, 240, 230, 0.45)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(curX, curY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Anchor reticle
    ctx.strokeStyle = pal.attractor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(startX, startY, 7, 0, Math.PI * 2);
    ctx.stroke();

    // Velocity readout tag near cursor
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(240, 237, 230, 0.85)';
    ctx.fillText(`v = ${speed.toFixed(1)}`, startX + 13, startY - 10);

    ctx.restore();
  }

  drawWellPreview(preview, pal) {
    const ctx = this.ctx;
    const { x, y, mass, radius, type } = preview;
    const accent =
      type === 'repulsor'
        ? pal.repulsor
        : type === 'vortex'
        ? pal.vortex
        : pal.attractor;

    ctx.save();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(x, y, radius + 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = `${accent}22`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(240, 237, 230, 0.9)';
    ctx.fillText(`M ${Math.round(mass)}`, x + radius + 14, y + 4);
    ctx.restore();
  }
}
