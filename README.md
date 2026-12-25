# Gravitas — Interactive Orbital & Particle Physics Playground

A real-time HTML5 Canvas orbital mechanics and particle physics sandbox deployed on GitHub Pages.

**Live site:** [https://dmancy.github.io/Antigravity-Test/](https://dmancy.github.io/Antigravity-Test/)

## Features

- **Symplectic Sub-Stepped Physics Engine** ([`physics.js`](physics.js)) — Stable orbital integration supporting up to 3,600 particles, orbiting binary gravity wells, anti-gravity repulsors, rotational vortices, and kinetic shockwaves.
- **Live Slingshot Trajectory Preview** — Drag anywhere in *Launch* mode to pull back and see a real-time predicted orbital curve through every active gravitational well before releasing.
- **High-DPI Velocity-Mapped Renderer** ([`renderer.js`](renderer.js)) — Smooth silk motion trails, additive luminance blending, optional gravitational vector field overlay, and four curated color palettes (*Solar Flare*, *Abyssal Teal*, *Thermal Ink*, *Tungsten Mono*).
- **Five Curated Presets** — *Binary Stars*, *Spiral Galaxy*, *Slingshot Stream*, *Solar Rings*, and *Zero-G Ember Drift*.
- **Zero Dependencies** — Pure ES modules, HTML5 Canvas, and Vanilla CSS with automated GitHub Pages deployment via GitHub Actions.

## Controls

| Action | Gesture / Key |
| --- | --- |
| Switch tools (*Launch*, *Stream*, *Well*, *Repulsor*, *Vortex*, *Pulse*) | `1` – `6` |
| Reposition any gravity well | Drag well |
| Delete a gravity well | Right-click well |
| Scale mass when placing a well | Click & drag outward |
| Pause / resume simulation | `Space` |
| Spawn radial burst | `B` |
| Toggle gravity vector field | `F` |
| Clear canvas | `C` |
| Open shortcuts overlay | `?` |

## Local Development

Serve the repository root with any static HTTP server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.
