/**
 * Gravitas Physics Engine
 * Symplectic sub-stepped N-body field simulation with attractors, repulsors,
 * rotational vortex wells, shockwaves, emitters, and trajectory prediction.
 */

export const MAX_PARTICLES = 3600;

export class PhysicsWorld {
  constructor(width, height) {
    this.width = width;
    this.height = height;

    // Simulation parameters
    this.gravityScale = 1.0;      // Global multiplier (-1.5 to 3.0)
    this.damping = 0.0015;        // Velocity drag per step (0 to 0.04)
    this.timeScale = 1.0;         // Time dilation (0.1 to 2.0)
    this.boundaryMode = 'bounce'; // 'bounce' | 'wrap' | 'open'
    this.softening = 520;         // Softening squared (px^2) prevents singularities
    this.paused = false;

    // Entities
    this.particles = [];
    this.wells = [];
    this.shockwaves = [];
    this.emitters = [];
    this.wallFlashes = [];

    // Metrics
    this.time = 0;
    this.kineticEnergy = 0;
    this.nextWellId = 1;
  }

  resize(width, height) {
    const scaleX = this.width > 0 ? width / this.width : 1;
    const scaleY = this.height > 0 ? height / this.height : 1;
    this.width = width;
    this.height = height;

    // Keep wells proportionally positioned on viewport resize
    for (const well of this.wells) {
      well.x *= scaleX;
      well.y *= scaleY;
      if (well.orbitCenter) {
        well.orbitCenter.x *= scaleX;
        well.orbitCenter.y *= scaleY;
      }
    }
    for (const emitter of this.emitters) {
      emitter.x *= scaleX;
      emitter.y *= scaleY;
    }
    for (const p of this.particles) {
      p.x *= scaleX;
      p.y *= scaleY;
      p.px = p.x;
      p.py = p.y;
    }
  }

  addWell({
    x,
    y,
    mass = 900,
    type = 'attractor', // 'attractor' | 'repulsor' | 'vortex'
    swirl = 0,
    orbitCenter = null,
    orbitRadius = 0,
    orbitAngle = 0,
    orbitSpeed = 0,
  }) {
    const well = {
      id: this.nextWellId++,
      x,
      y,
      mass,
      type,
      swirl: type === 'vortex' ? (swirl || 0.72) : swirl,
      radius: this.massToRadius(mass),
      age: 0,
      orbitCenter,
      orbitRadius,
      orbitAngle,
      orbitSpeed,
    };
    this.wells.push(well);
    return well;
  }

  massToRadius(mass) {
    return Math.max(11, Math.min(34, 8 + Math.sqrt(Math.abs(mass)) * 0.42));
  }

  removeWell(id) {
    const idx = this.wells.findIndex((w) => w.id === id);
    if (idx !== -1) {
      this.wells.splice(idx, 1);
      return true;
    }
    return false;
  }

  findWellAt(x, y, extraHitRadius = 14) {
    for (let i = this.wells.length - 1; i >= 0; i--) {
      const w = this.wells[i];
      const dx = x - w.x;
      const dy = y - w.y;
      const hitR = w.radius + extraHitRadius;
      if (dx * dx + dy * dy <= hitR * hitR) {
        return w;
      }
    }
    return null;
  }

  spawnParticle(x, y, vx = 0, vy = 0, size = null, hueOffset = 0) {
    const pSize = size ?? (1.15 + Math.random() * 1.45);
    const p = {
      x,
      y,
      px: x,
      py: y,
      vx,
      vy,
      size: pSize,
      speed: Math.hypot(vx, vy),
      age: 0,
      hueOffset,
    };
    if (this.particles.length >= MAX_PARTICLES) {
      // Recycle oldest particle in ring-buffer style
      this.particles.shift();
    }
    this.particles.push(p);
    return p;
  }

  spawnBurst(x, y, count = 48, baseVx = 0, baseVy = 0, spread = 2.6) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = (0.35 + Math.random() * 0.9) * spread;
      const jitterR = Math.random() * 8;
      this.spawnParticle(
        x + Math.cos(angle) * jitterR,
        y + Math.sin(angle) * jitterR,
        baseVx + Math.cos(angle) * speed,
        baseVy + Math.sin(angle) * speed,
        1.1 + Math.random() * 1.6,
        (Math.random() - 0.5) * 0.12
      );
    }
  }

  spawnSlingshotGroup(x, y, vx, vy, count = 18) {
    if (count <= 1) {
      this.spawnParticle(x, y, vx, vy, 2.2, 0);
      return;
    }
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * 10;
      const dv = 0.28;
      this.spawnParticle(
        x + Math.cos(angle) * r,
        y + Math.sin(angle) * r,
        vx + (Math.random() - 0.5) * dv,
        vy + (Math.random() - 0.5) * dv,
        1.2 + Math.random() * 1.4,
        (Math.random() - 0.5) * 0.1
      );
    }
  }

  triggerShockwave(x, y, strength = 10.5, maxRadius = 420) {
    this.shockwaves.push({
      x,
      y,
      radius: 8,
      prevRadius: 0,
      maxRadius,
      speed: 14,
      strength,
      alpha: 1,
    });
  }

  /**
   * Compute gravitational & vortex acceleration at a point (x, y)
   */
  sampleAcceleration(x, y) {
    let ax = 0;
    let ay = 0;
    const gScale = this.gravityScale;
    const soft = this.softening;

    for (let i = 0; i < this.wells.length; i++) {
      const w = this.wells[i];
      const dx = w.x - x;
      const dy = w.y - y;
      const distSq = dx * dx + dy * dy + soft;
      const invDist = 1 / Math.sqrt(distSq);
      const invDist3 = invDist / distSq;

      let sign = 1;
      if (w.type === 'repulsor') sign = -1;

      const radialMag = w.mass * gScale * sign * invDist3;
      ax += dx * radialMag;
      ay += dy * radialMag;

      if (w.swirl !== 0) {
        // Gentle tangential torque sustains spiral rotation without exceeding escape velocity
        const tangMag = (w.mass * w.swirl * Math.abs(gScale) * 0.0022) / (distSq + 1800);
        ax += -dy * tangMag;
        ay += dx * tangMag;
      }
    }

    return { ax, ay };
  }

  /**
   * Forward-integrate a lightweight trajectory preview for the slingshot tool
   */
  predictTrajectory(startX, startY, startVx, startVy, steps = 90) {
    const points = [{ x: startX, y: startY }];
    let x = startX;
    let y = startY;
    let vx = startVx;
    let vy = startVy;
    const dt = 0.65;
    const drag = Math.max(0, 1 - this.damping * dt);

    for (let s = 0; s < steps; s++) {
      const { ax, ay } = this.sampleAcceleration(x, y);
      vx = (vx + ax * dt) * drag;
      vy = (vy + ay * dt) * drag;
      x += vx * dt;
      y += vy * dt;

      if (this.boundaryMode === 'bounce') {
        if (x < 0) { x = 0; vx = Math.abs(vx) * 0.88; }
        else if (x > this.width) { x = this.width; vx = -Math.abs(vx) * 0.88; }
        if (y < 0) { y = 0; vy = Math.abs(vy) * 0.88; }
        else if (y > this.height) { y = this.height; vy = -Math.abs(vy) * 0.88; }
      } else if (this.boundaryMode === 'wrap') {
        if (x < 0) x += this.width;
        else if (x > this.width) x -= this.width;
        if (y < 0) y += this.height;
        else if (y > this.height) y -= this.height;
      }

      if (s % 2 === 0) {
        points.push({ x, y });
      }
    }
    return points;
  }

  step(frameDt = 1) {
    if (this.paused) return;

    const clampedDt = Math.min(frameDt, 2.2) * this.timeScale;
    const subSteps = 2;
    const dt = clampedDt / subSteps;
    this.time += clampedDt;

    // Update orbiting wells
    for (let i = 0; i < this.wells.length; i++) {
      const w = this.wells[i];
      w.age += clampedDt;
      if (w.orbitCenter && w.orbitSpeed !== 0) {
        w.orbitAngle += w.orbitSpeed * clampedDt;
        w.x = w.orbitCenter.x + Math.cos(w.orbitAngle) * w.orbitRadius;
        w.y = w.orbitCenter.y + Math.sin(w.orbitAngle) * w.orbitRadius;
      }
    }

    // Update continuous emitters
    for (let i = 0; i < this.emitters.length; i++) {
      const e = this.emitters[i];
      e.accum = (e.accum || 0) + clampedDt * e.rate;
      while (e.accum >= 1) {
        e.accum -= 1;
        const spreadAngle = (Math.random() - 0.5) * e.spread;
        const cos = Math.cos(spreadAngle);
        const sin = Math.sin(spreadAngle);
        const vx = e.vx * cos - e.vy * sin;
        const vy = e.vx * sin + e.vy * cos;
        this.spawnParticle(
          e.x + (Math.random() - 0.5) * 4,
          e.y + (Math.random() - 0.5) * 4,
          vx,
          vy,
          1.25 + Math.random() * 1.1,
          (Math.random() - 0.5) * 0.08
        );
      }
    }

    // Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.prevRadius = sw.radius;
      sw.radius += sw.speed * clampedDt;
      sw.alpha = Math.max(0, 1 - sw.radius / sw.maxRadius);
      if (sw.radius >= sw.maxRadius) {
        this.shockwaves.splice(i, 1);
      }
    }

    // Decay wall flashes
    for (let i = this.wallFlashes.length - 1; i >= 0; i--) {
      this.wallFlashes[i].alpha -= 0.06 * clampedDt;
      if (this.wallFlashes[i].alpha <= 0) {
        this.wallFlashes.splice(i, 1);
      }
    }

    const gScale = this.gravityScale;
    const soft = this.softening;
    const drag = Math.max(0, 1 - this.damping * dt);
    const width = this.width;
    const height = this.height;
    const mode = this.boundaryMode;
    const wells = this.wells;
    const wLen = wells.length;
    const shockwaves = this.shockwaves;
    const sLen = shockwaves.length;

    let totalKE = 0;

    // Store previous frame positions for crisp trail segments
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.px = p.x;
      p.py = p.y;
    }

    for (let step = 0; step < subSteps; step++) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        let ax = 0;
        let ay = 0;

        for (let j = 0; j < wLen; j++) {
          const w = wells[j];
          const dx = w.x - p.x;
          const dy = w.y - p.y;
          const distSq = dx * dx + dy * dy + soft;
          const invDist = 1 / Math.sqrt(distSq);
          const invDist3 = invDist / distSq;

          const sign = w.type === 'repulsor' ? -1 : 1;
          const radialMag = w.mass * gScale * sign * invDist3;
          ax += dx * radialMag;
          ay += dy * radialMag;

          if (w.swirl !== 0) {
            const tangMag = (w.mass * w.swirl * Math.abs(gScale) * 0.0022) / (distSq + 1800);
            ax += -dy * tangMag;
            ay += dx * tangMag;
          }
        }

        // Shockwave impulse on first substep
        if (step === 0 && sLen > 0) {
          for (let s = 0; s < sLen; s++) {
            const sw = shockwaves[s];
            const dx = p.x - sw.x;
            const dy = p.y - sw.y;
            const dist = Math.hypot(dx, dy);
            const band = 26;
            if (dist > 1 && Math.abs(dist - sw.radius) < band) {
              const falloff = (1 - Math.abs(dist - sw.radius) / band) * sw.alpha;
              const impulse = (sw.strength * falloff) / (1 + dist * 0.008);
              p.vx += (dx / dist) * impulse;
              p.vy += (dy / dist) * impulse;
            }
          }
        }

        // Symplectic Euler integration
        p.vx = (p.vx + ax * dt) * drag;
        p.vy = (p.vy + ay * dt) * drag;

        // Soft speed cap to prevent numerical blow-up on extreme slingshots
        const speedSq = p.vx * p.vx + p.vy * p.vy;
        if (speedSq > 484) { // max 22 px/step
          const inv = 22 / Math.sqrt(speedSq);
          p.vx *= inv;
          p.vy *= inv;
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;

        // Boundary handling
        if (mode === 'bounce') {
          const restitution = 0.86;
          if (p.x < 1) {
            p.x = 1;
            p.vx = Math.abs(p.vx) * restitution;
            if (step === 0 && p.vx > 3.5 && this.wallFlashes.length < 18) {
              this.wallFlashes.push({ x: 0, y: p.y, side: 'left', alpha: 0.45 });
            }
          } else if (p.x > width - 1) {
            p.x = width - 1;
            p.vx = -Math.abs(p.vx) * restitution;
            if (step === 0 && -p.vx > 3.5 && this.wallFlashes.length < 18) {
              this.wallFlashes.push({ x: width, y: p.y, side: 'right', alpha: 0.45 });
            }
          }
          if (p.y < 1) {
            p.y = 1;
            p.vy = Math.abs(p.vy) * restitution;
            if (step === 0 && p.vy > 3.5 && this.wallFlashes.length < 18) {
              this.wallFlashes.push({ x: p.x, y: 0, side: 'top', alpha: 0.45 });
            }
          } else if (p.y > height - 1) {
            p.y = height - 1;
            p.vy = -Math.abs(p.vy) * restitution;
            if (step === 0 && -p.vy > 3.5 && this.wallFlashes.length < 18) {
              this.wallFlashes.push({ x: p.x, y: height, side: 'bottom', alpha: 0.45 });
            }
          }
        } else if (mode === 'wrap') {
          if (p.x < 0) { p.x += width; p.px = p.x; }
          else if (p.x > width) { p.x -= width; p.px = p.x; }
          if (p.y < 0) { p.y += height; p.py = p.y; }
          else if (p.y > height) { p.y -= height; p.py = p.y; }
        } else if (mode === 'open') {
          const margin = 240;
          if (
            p.x < -margin ||
            p.x > width + margin ||
            p.y < -margin ||
            p.y > height + margin
          ) {
            this.particles.splice(i, 1);
            continue;
          }
        }

        if (step === subSteps - 1) {
          p.speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
          p.age += clampedDt;
          totalKE += 0.5 * p.speed * p.speed;
        }
      }
    }

    this.kineticEnergy = totalKE;
  }

  clearAll() {
    this.particles.length = 0;
    this.wells.length = 0;
    this.shockwaves.length = 0;
    this.emitters.length = 0;
    this.wallFlashes.length = 0;
  }

  clearParticles() {
    this.particles.length = 0;
  }

  /**
   * Load one of five curated astronomical/physical presets
   */
  loadPreset(name) {
    this.clearAll();
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const minDim = Math.min(this.width, this.height);

    if (name === 'binary') {
      this.gravityScale = 1.05;
      this.damping = 0.0006;
      this.boundaryMode = 'bounce';

      const orbitR = Math.min(130, minDim * 0.16);
      const center = { x: cx, y: cy };

      this.addWell({
        x: cx - orbitR,
        y: cy,
        mass: 1150,
        type: 'attractor',
        orbitCenter: center,
        orbitRadius: orbitR,
        orbitAngle: Math.PI,
        orbitSpeed: 0.0075,
      });
      this.addWell({
        x: cx + orbitR,
        y: cy,
        mass: 1150,
        type: 'attractor',
        orbitCenter: center,
        orbitRadius: orbitR,
        orbitAngle: 0,
        orbitSpeed: 0.0075,
      });

      // Spawn stable circumbinary ring + inner figure-8 streams
      const totalMass = 2300 * this.gravityScale;
      const count = 900;
      for (let i = 0; i < count; i++) {
        const isInner = i < 220;
        const r = isInner
          ? orbitR * (0.45 + Math.random() * 0.85)
          : orbitR * 1.45 + Math.random() * Math.min(260, minDim * 0.31);
        const angle = Math.random() * Math.PI * 2;
        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        const orbitalV = Math.sqrt(totalMass / Math.sqrt(r * r + this.softening)) * (isInner ? 0.72 : 0.96);
        const jitter = 0.92 + Math.random() * 0.16;
        const vx = -Math.sin(angle) * orbitalV * jitter;
        const vy = Math.cos(angle) * orbitalV * jitter;
        this.spawnParticle(x, y, vx, vy, 1.05 + Math.random() * 1.45, (Math.random() - 0.5) * 0.1);
      }
      return { trailAlpha: 0.11, palette: 'solar' };
    }

    if (name === 'galaxy') {
      this.gravityScale = 1.15;
      this.damping = 0.0035;
      this.boundaryMode = 'open';

      const coreMass = 2600;
      this.addWell({
        x: cx,
        y: cy,
        mass: coreMass,
        type: 'vortex',
        swirl: 0.48,
      });

      const arms = 3;
      const maxR = Math.min(340, minDim * 0.44);
      const count = 1250;
      for (let i = 0; i < count; i++) {
        const arm = i % arms;
        const frac = Math.pow(Math.random(), 0.72);
        const r = 28 + frac * maxR;
        const armAngle = (arm * Math.PI * 2) / arms + frac * 3.1;
        const scatter = (Math.random() - 0.5) * (0.55 + frac * 0.6);
        const angle = armAngle + scatter;

        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        const v = Math.sqrt((coreMass * this.gravityScale) / Math.sqrt(r * r + this.softening)) * 0.92;
        this.spawnParticle(
          x,
          y,
          -Math.sin(angle) * v,
          Math.cos(angle) * v,
          0.95 + (1 - frac) * 1.3 + Math.random() * 0.5,
          frac * 0.25
        );
      }
      return { trailAlpha: 0.12, palette: 'biolum' };
    }

    if (name === 'gauntlet') {
      this.gravityScale = 1.1;
      this.damping = 0.0005;
      this.boundaryMode = 'open';

      const spreadX = Math.min(260, this.width * 0.24);
      const spreadY = Math.min(110, this.height * 0.16);

      this.addWell({ x: cx - spreadX * 0.55, y: cy - spreadY, mass: 1100, type: 'attractor' });
      this.addWell({ x: cx, y: cy + spreadY * 0.45, mass: 950, type: 'repulsor' });
      this.addWell({ x: cx + spreadX * 0.65, y: cy - spreadY * 0.7, mass: 1250, type: 'attractor' });
      this.addWell({ x: cx + spreadX * 0.1, y: cy - spreadY * 1.45, mass: 700, type: 'repulsor' });

      this.emitters.push({
        x: Math.max(48, cx - spreadX * 1.55),
        y: cy + spreadY * 0.25,
        vx: 4.9,
        vy: -1.15,
        rate: 2.8,
        spread: 0.14,
      });

      // Pre-seed stream so it looks alive immediately
      for (let k = 0; k < 140; k++) {
        this.step(1);
      }
      return { trailAlpha: 0.09, palette: 'thermal' };
    }

    if (name === 'solar') {
      this.gravityScale = 1.0;
      this.damping = 0.0001;
      this.boundaryMode = 'open';

      const sunMass = 2600;
      this.addWell({ x: cx, y: cy, mass: sunMass, type: 'attractor' });

      const rings = [
        { r: minDim * 0.12, count: 140, width: 10 },
        { r: minDim * 0.21, count: 220, width: 16 },
        { r: minDim * 0.31, count: 280, width: 22 },
        { r: minDim * 0.41, count: 240, width: 18 },
      ];

      for (const ring of rings) {
        for (let i = 0; i < ring.count; i++) {
          const angle = (Math.PI * 2 * i) / ring.count + (Math.random() - 0.5) * 0.08;
          const r = Math.max(40, ring.r + (Math.random() - 0.5) * ring.width);
          const v = Math.sqrt((sunMass * this.gravityScale) / Math.sqrt(r * r + this.softening));
          this.spawnParticle(
            cx + Math.cos(angle) * r,
            cy + Math.sin(angle) * r,
            -Math.sin(angle) * v,
            Math.cos(angle) * v,
            1.15 + Math.random() * 1.2,
            (r / (minDim * 0.45)) * 0.15
          );
        }
      }
      return { trailAlpha: 0.08, palette: 'solar' };
    }

    if (name === 'drift') {
      this.gravityScale = 0.0;
      this.damping = 0.0025;
      this.boundaryMode = 'wrap';

      const count = 620;
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.4 + Math.random() * 2.2;
        this.spawnParticle(
          Math.random() * this.width,
          Math.random() * this.height,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          1.2 + Math.random() * 1.8,
          (Math.random() - 0.5) * 0.2
        );
      }
      return { trailAlpha: 0.16, palette: 'silver' };
    }

    return { trailAlpha: 0.11, palette: 'solar' };
  }
}
