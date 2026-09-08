# Frontend Design Rules — "Antigravity" Vibe

These rules apply to ALL frontend work in this workspace. Follow them strictly.

---

## 🎨 Design Principles

### Weightlessness
- UI cards and elements must appear to **float**.
- Use layered, soft, diffused drop-shadows:
  ```css
  box-shadow: 0 20px 40px rgba(0,0,0,0.05);
  ```
- Layer multiple shadows for depth (near + far).

### Spatial Depth
- Utilize **Z-axis layering** — backgrounds feel deep, foreground elements pop.
- Use CSS `perspective` to push the spatial illusion further.
- Backgrounds sit back; interactive elements lean forward.

### Glassmorphism
- Translucent panels with `backdrop-filter: blur(12px)`.
- Semi-transparent borders: `border: 1px solid rgba(255,255,255,0.15)`.
- Subtle inner glow or gradient overlay on glass surfaces.

### Isometric Snapping
- Dashboard card grids and hero sections may be tilted into isometric perspective:
  ```css
  transform: rotateX(60deg) rotateZ(-45deg);
  ```
- Use sparingly — primarily for showcase/hero moments.

---

## 🎬 Motion & Animation Rules

- **No instant snaps**: All state changes must have smooth transitions — minimum `0.3s ease-out`.
- **Scroll Hijacking (Tasteful)**: Use GSAP `ScrollTrigger` to float elements into view from Y-axis with slight rotation.
- **Staggered Entrances**: Card grids must cascade in with `0.1s` stagger — like dominoes.
- **Parallax**: Background elements scroll slower than foreground to enhance 3D illusion.

---

## 🚧 Execution Constraints

- Write **modular, reusable components**.
- **Respect `prefers-reduced-motion: reduce`** — disable all animations for opted-out users.
- **Performance-first**:
  - `will-change: transform` on animated elements (GPU offload).
  - Never animate `box-shadow` or `filter` in continuous loops — only on state transitions.
  - Animate only `transform` and `opacity`.
