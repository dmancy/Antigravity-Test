import { PhysicsWorld } from './physics.js';
import { PhysicsRenderer, PALETTES } from './renderer.js';

const TOOL_HINTS = {
  slingshot: 'Drag to launch · Drag well to move · Right-click well to delete',
  brush: 'Hold & drag to paint particle streams with cursor velocity',
  attractor: 'Click to place a gravity well · Drag outward to scale mass',
  repulsor: 'Click to place a repulsor · Drag outward to scale force',
  vortex: 'Click to place a swirling vortex · Drag outward to scale mass',
  shockwave: 'Click anywhere to trigger a radial kinetic shockwave',
};

class GravitasApp {
  constructor() {
    this.canvas = document.getElementById('sim-canvas');
    this.world = new PhysicsWorld(window.innerWidth, window.innerHeight);
    this.renderer = new PhysicsRenderer(this.canvas);

    this.activeTool = 'slingshot';
    this.launchClusterSize = 18;
    this.activePreset = 'binary';

    // Pointer interaction state
    this.pointer = {
      down: false,
      x: 0,
      y: 0,
      prevX: 0,
      prevY: 0,
      startX: 0,
      startY: 0,
      draggedWell: null,
      hoveredWell: null,
      slingshot: null,
      placingWell: null,
    };

    // FPS tracking
    this.lastFrameTime = performance.now();
    this.fpsFrames = 0;
    this.fpsAccum = 0;
    this.currentFps = 60;

    this.cacheDom();
    this.buildPaletteButtons();
    this.bindEvents();
    this.handleResize();

    // Auto-collapse inspector on compact mobile screens
    if (window.innerWidth < 760) {
      this.setInspectorOpen(false);
    }

    // Boot directly into Binary Star System preset
    this.applyPreset('binary');

    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  cacheDom() {
    this.elParticles = document.getElementById('stat-particles');
    this.elWells = document.getElementById('stat-wells');
    this.elFps = document.getElementById('stat-fps');
    this.elHint = document.getElementById('context-hint');

    this.inspectorPanel = document.getElementById('inspector-panel');
    this.btnToggleInspector = document.getElementById('btn-toggle-inspector');

    this.sliderGravity = document.getElementById('slider-gravity');
    this.valGravity = document.getElementById('val-gravity');
    this.sliderDamping = document.getElementById('slider-damping');
    this.valDamping = document.getElementById('val-damping');
    this.sliderTrails = document.getElementById('slider-trails');
    this.valTrails = document.getElementById('val-trails');
    this.sliderTimescale = document.getElementById('slider-timescale');
    this.valTimescale = document.getElementById('val-timescale');
    this.sliderBurst = document.getElementById('slider-burst');
    this.valBurst = document.getElementById('val-burst');

    this.toggleField = document.getElementById('toggle-field');
    this.toggleGlow = document.getElementById('toggle-glow');

    this.btnPause = document.getElementById('btn-pause');
    this.labelPause = document.getElementById('label-pause');
    this.iconPause = document.getElementById('icon-pause');
    this.btnBurst = document.getElementById('btn-burst');
    this.btnClear = document.getElementById('btn-clear');

    this.helpModal = document.getElementById('help-modal');
    this.btnHelp = document.getElementById('btn-help');
    this.btnCloseHelp = document.getElementById('btn-close-help');

    this.paletteGrid = document.getElementById('palette-grid');
    this.presetButtons = Array.from(document.querySelectorAll('[data-preset]'));
    this.toolButtons = Array.from(document.querySelectorAll('[data-tool]'));
    this.boundaryButtons = Array.from(document.querySelectorAll('[data-boundary]'));
  }

  buildPaletteButtons() {
    this.paletteGrid.innerHTML = '';
    this.paletteButtons = [];

    for (const [key, pal] of Object.entries(PALETTES)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'palette-btn';
      btn.dataset.palette = key;
      btn.id = `palette-${key}`;

      const dots = document.createElement('span');
      dots.className = 'swatch-dots';
      for (const hex of pal.swatch) {
        const dot = document.createElement('span');
        dot.className = 'swatch-dot';
        dot.style.backgroundColor = hex;
        dots.appendChild(dot);
      }

      const name = document.createElement('span');
      name.textContent = pal.name;

      btn.appendChild(dots);
      btn.appendChild(name);
      btn.addEventListener('click', () => this.setPalette(key));
      this.paletteGrid.appendChild(btn);
      this.paletteButtons.push(btn);
    }
  }

  bindEvents() {
    window.addEventListener('resize', () => this.handleResize());

    // Canvas pointer interactions
    this.canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    window.addEventListener('pointermove', (e) => this.onPointerMove(e));
    window.addEventListener('pointerup', (e) => this.onPointerUp(e));
    this.canvas.addEventListener('contextmenu', (e) => this.onContextMenu(e));

    // Tool dock buttons
    for (const btn of this.toolButtons) {
      btn.addEventListener('click', () => this.setTool(btn.dataset.tool));
    }

    // Preset buttons
    for (const btn of this.presetButtons) {
      btn.addEventListener('click', () => this.applyPreset(btn.dataset.preset));
    }

    // Boundary segmented control
    for (const btn of this.boundaryButtons) {
      btn.addEventListener('click', () => this.setBoundaryMode(btn.dataset.boundary));
    }

    // Sliders
    this.sliderGravity.addEventListener('input', () => {
      this.world.gravityScale = parseFloat(this.sliderGravity.value);
      this.syncReadouts();
    });

    this.sliderDamping.addEventListener('input', () => {
      this.world.damping = parseFloat(this.sliderDamping.value);
      this.syncReadouts();
    });

    this.sliderTrails.addEventListener('input', () => {
      const persistence = parseFloat(this.sliderTrails.value);
      this.renderer.trailAlpha = Number((1 - persistence).toFixed(3));
      this.syncReadouts();
    });

    this.sliderTimescale.addEventListener('input', () => {
      this.world.timeScale = parseFloat(this.sliderTimescale.value);
      this.syncReadouts();
    });

    this.sliderBurst.addEventListener('input', () => {
      this.launchClusterSize = parseInt(this.sliderBurst.value, 10);
      this.syncReadouts();
    });

    // Toggles
    this.toggleField.addEventListener('change', () => {
      this.renderer.showField = this.toggleField.checked;
    });

    this.toggleGlow.addEventListener('change', () => {
      this.renderer.showGlow = this.toggleGlow.checked;
    });

    // Transport & actions
    this.btnPause.addEventListener('click', () => this.togglePause());
    this.btnBurst.addEventListener('click', () => this.spawnCenterBurst());
    this.btnClear.addEventListener('click', () => {
      this.world.clearAll();
      this.renderer.hardClear();
      this.activePreset = null;
      this.updatePresetButtons();
    });

    // Inspector toggle
    this.btnToggleInspector.addEventListener('click', () => {
      const isCollapsed = this.inspectorPanel.classList.contains('collapsed');
      this.setInspectorOpen(isCollapsed);
    });

    // Help modal
    this.btnHelp.addEventListener('click', () => this.setHelpOpen(true));
    this.btnCloseHelp.addEventListener('click', () => this.setHelpOpen(false));
    this.helpModal.addEventListener('click', (e) => {
      if (e.target === this.helpModal) this.setHelpOpen(false);
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
  }

  handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.world.resize(w, h);
    this.renderer.resize(w, h);
  }

  setInspectorOpen(open) {
    this.inspectorPanel.classList.toggle('collapsed', !open);
    this.btnToggleInspector.setAttribute('aria-expanded', String(open));
  }

  setHelpOpen(open) {
    this.helpModal.classList.toggle('open', open);
  }

  setTool(tool) {
    this.activeTool = tool;
    for (const btn of this.toolButtons) {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    }
    this.elHint.textContent = TOOL_HINTS[tool] || '';
  }

  setPalette(key) {
    if (!PALETTES[key]) return;
    this.renderer.setPalette(key);
    for (const btn of this.paletteButtons) {
      btn.classList.toggle('active', btn.dataset.palette === key);
    }
  }

  setBoundaryMode(mode) {
    this.world.boundaryMode = mode;
    for (const btn of this.boundaryButtons) {
      btn.classList.toggle('active', btn.dataset.boundary === mode);
    }
  }

  applyPreset(name) {
    this.activePreset = name;
    const config = this.world.loadPreset(name);
    if (config.palette) {
      this.setPalette(config.palette);
    }
    if (typeof config.trailAlpha === 'number') {
      this.renderer.trailAlpha = config.trailAlpha;
      this.sliderTrails.value = String((1 - config.trailAlpha).toFixed(2));
    }

    this.sliderGravity.value = String(this.world.gravityScale);
    this.sliderDamping.value = String(this.world.damping);
    this.setBoundaryMode(this.world.boundaryMode);
    this.world.paused = false;
    this.updatePauseUi();
    this.updatePresetButtons();
    this.syncReadouts();
    this.renderer.hardClear();
  }

  updatePresetButtons() {
    for (const btn of this.presetButtons) {
      btn.classList.toggle('active', btn.dataset.preset === this.activePreset);
    }
  }

  syncReadouts() {
    this.valGravity.textContent = `${this.world.gravityScale.toFixed(2)}×`;
    this.valDamping.textContent = this.world.damping.toFixed(4);
    const persistPct = Math.round((1 - this.renderer.trailAlpha) * 100);
    this.valTrails.textContent = `${persistPct}%`;
    this.valTimescale.textContent = `${this.world.timeScale.toFixed(2)}×`;
    this.valBurst.textContent = String(this.launchClusterSize);
  }

  togglePause() {
    this.world.paused = !this.world.paused;
    this.updatePauseUi();
  }

  updatePauseUi() {
    if (this.world.paused) {
      this.labelPause.textContent = 'Play';
      this.iconPause.innerHTML = '<polygon points="8,5 19,12 8,19" fill="currentColor" stroke="none" />';
      this.btnPause.classList.add('active');
    } else {
      this.labelPause.textContent = 'Pause';
      this.iconPause.innerHTML =
        '<line x1="9" y1="6" x2="9" y2="18" /><line x1="15" y1="6" x2="15" y2="18" />';
      this.btnPause.classList.remove('active');
    }
  }

  spawnCenterBurst() {
    const cx = this.world.width * 0.5 + (Math.random() - 0.5) * 120;
    const cy = this.world.height * 0.5 + (Math.random() - 0.5) * 90;
    this.world.spawnBurst(cx, cy, Math.max(40, this.launchClusterSize * 3), 0, 0, 3.8);
    this.world.triggerShockwave(cx, cy, 5.5, 220);
  }

  getCanvasCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  onContextMenu(e) {
    e.preventDefault();
    const { x, y } = this.getCanvasCoords(e);
    const hit = this.world.findWellAt(x, y, 16);
    if (hit) {
      this.world.removeWell(hit.id);
      this.pointer.hoveredWell = null;
    }
  }

  onPointerDown(e) {
    if (e.button === 2) return; // Handled by contextmenu
    const { x, y } = this.getCanvasCoords(e);

    this.pointer.down = true;
    this.pointer.x = x;
    this.pointer.y = y;
    this.pointer.prevX = x;
    this.pointer.prevY = y;
    this.pointer.startX = x;
    this.pointer.startY = y;

    // Allow grabbing & dragging an existing well from any tool except shockwave/brush
    if (this.activeTool !== 'shockwave' && this.activeTool !== 'brush') {
      const hitWell = this.world.findWellAt(x, y, 12);
      if (hitWell) {
        this.pointer.draggedWell = hitWell;
        // Unlock binary orbital lock if user manually repositions a well
        hitWell.orbitCenter = null;
        hitWell.orbitSpeed = 0;
        this.canvas.classList.add('cursor-grabbing');
        return;
      }
    }

    if (this.activeTool === 'slingshot') {
      this.pointer.slingshot = {
        startX: x,
        startY: y,
        curX: x,
        curY: y,
        vx: 0,
        vy: 0,
        speed: 0,
        trajectory: [],
      };
    } else if (this.activeTool === 'brush') {
      this.world.spawnBurst(x, y, 8, 0, 0, 1.2);
    } else if (
      this.activeTool === 'attractor' ||
      this.activeTool === 'repulsor' ||
      this.activeTool === 'vortex'
    ) {
      const defaultMass = 1100;
      this.pointer.placingWell = {
        x,
        y,
        type: this.activeTool,
        mass: defaultMass,
        radius: this.world.massToRadius(defaultMass),
      };
    } else if (this.activeTool === 'shockwave') {
      this.world.triggerShockwave(x, y, 11.5, 440);
    }
  }

  onPointerMove(e) {
    const { x, y } = this.getCanvasCoords(e);
    const vxMove = x - this.pointer.x;
    const vyMove = y - this.pointer.y;
    this.pointer.prevX = this.pointer.x;
    this.pointer.prevY = this.pointer.y;
    this.pointer.x = x;
    this.pointer.y = y;

    if (!this.pointer.down) {
      const hit = this.world.findWellAt(x, y, 12);
      this.pointer.hoveredWell = hit;
      this.canvas.classList.toggle(
        'cursor-grab',
        Boolean(hit) && this.activeTool !== 'shockwave' && this.activeTool !== 'brush'
      );
      return;
    }

    if (this.pointer.draggedWell) {
      this.pointer.draggedWell.x = x;
      this.pointer.draggedWell.y = y;
      return;
    }

    if (this.pointer.slingshot) {
      const s = this.pointer.slingshot;
      s.curX = x;
      s.curY = y;
      const pullX = s.startX - x;
      const pullY = s.startY - y;
      const scale = 0.055;
      s.vx = Math.max(-14, Math.min(14, pullX * scale));
      s.vy = Math.max(-14, Math.min(14, pullY * scale));
      s.speed = Math.hypot(s.vx, s.vy);
      s.trajectory = this.world.predictTrajectory(s.startX, s.startY, s.vx, s.vy, 95);
      return;
    }

    if (this.pointer.placingWell) {
      const pw = this.pointer.placingWell;
      const dist = Math.hypot(x - pw.x, y - pw.y);
      pw.mass = Math.max(450, Math.min(4800, 950 + dist * 24));
      pw.radius = this.world.massToRadius(pw.mass);
      return;
    }

    if (this.activeTool === 'brush') {
      const count = 4;
      for (let i = 0; i < count; i++) {
        const t = i / count;
        const px = this.pointer.prevX + (x - this.pointer.prevX) * t;
        const py = this.pointer.prevY + (y - this.pointer.prevY) * t;
        this.world.spawnParticle(
          px + (Math.random() - 0.5) * 8,
          py + (Math.random() - 0.5) * 8,
          vxMove * 0.24 + (Math.random() - 0.5) * 0.85,
          vyMove * 0.24 + (Math.random() - 0.5) * 0.85,
          1.15 + Math.random() * 1.4,
          (Math.random() - 0.5) * 0.1
        );
      }
    }
  }

  onPointerUp() {
    if (!this.pointer.down) return;
    this.pointer.down = false;

    if (this.pointer.draggedWell) {
      this.pointer.draggedWell = null;
      this.canvas.classList.remove('cursor-grabbing');
      return;
    }

    if (this.pointer.slingshot) {
      const s = this.pointer.slingshot;
      if (s.speed < 0.25) {
        // Simple click spawns a gentle local burst
        this.world.spawnBurst(s.startX, s.startY, Math.max(12, this.launchClusterSize), 0, 0, 2.2);
      } else {
        this.world.spawnSlingshotGroup(s.startX, s.startY, s.vx, s.vy, this.launchClusterSize);
      }
      this.pointer.slingshot = null;
      return;
    }

    if (this.pointer.placingWell) {
      const pw = this.pointer.placingWell;
      this.world.addWell({
        x: pw.x,
        y: pw.y,
        mass: pw.mass,
        type: pw.type,
      });
      this.pointer.placingWell = null;
    }
  }

  onKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
      return;
    }

    if (e.key === 'Escape') {
      this.setHelpOpen(false);
      return;
    }

    if (e.key === '?' || (e.shiftKey && e.key === '/')) {
      const isOpen = this.helpModal.classList.contains('open');
      this.setHelpOpen(!isOpen);
      return;
    }

    const toolMap = {
      '1': 'slingshot',
      '2': 'brush',
      '3': 'attractor',
      '4': 'repulsor',
      '5': 'vortex',
      '6': 'shockwave',
    };
    if (toolMap[e.key]) {
      this.setTool(toolMap[e.key]);
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      this.togglePause();
    } else if (e.key === 'b' || e.key === 'B') {
      this.spawnCenterBurst();
    } else if (e.key === 'c' || e.key === 'C') {
      this.world.clearAll();
      this.renderer.hardClear();
      this.activePreset = null;
      this.updatePresetButtons();
    } else if (e.key === 'f' || e.key === 'F') {
      this.toggleField.checked = !this.toggleField.checked;
      this.renderer.showField = this.toggleField.checked;
    }
  }

  loop(now) {
    const dtMs = now - this.lastFrameTime;
    this.lastFrameTime = now;
    const frameDt = Math.max(0.2, Math.min(2.2, dtMs / 16.6667));

    this.world.step(frameDt);

    this.renderer.render(this.world, {
      hoveredWellId: this.pointer.hoveredWell?.id ?? null,
      draggedWellId: this.pointer.draggedWell?.id ?? null,
      slingshot: this.pointer.slingshot,
      placingWell: this.pointer.placingWell,
    });

    // Update FPS & telemetry smoothly ~4 times per second
    this.fpsFrames++;
    this.fpsAccum += dtMs;
    if (this.fpsAccum >= 240) {
      this.currentFps = Math.round((this.fpsFrames * 1000) / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
      this.elParticles.textContent = String(this.world.particles.length);
      this.elWells.textContent = String(this.world.wells.length);
      this.elFps.textContent = String(Math.min(144, this.currentFps));
    }

    requestAnimationFrame(this.loop);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new GravitasApp();
});
