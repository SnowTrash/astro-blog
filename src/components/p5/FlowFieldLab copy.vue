<template>
  <div class="lab">

    <!-- ══ TOP BAR ══════════════════════════════════════════════════ -->
    <header class="topbar">
      <div class="topbar__title">
        <span class="topbar__tag">∇ · F</span>
        <h1>Flow Field Laboratory</h1>
      </div>
      <div class="topbar__meta">
        <span class="fps-badge">{{ fps }} fps</span>
      </div>
    </header>

    <!-- ══ MAIN LAYOUT ═══════════════════════════════════════════════ -->
    <div class="layout">

      <!-- LEFT: controls + equation info -->
      <aside class="sidebar">

        <!-- Field selector -->
        <section class="panel">
          <h2 class="panel__title">Field equation</h2>
          <div class="field-list">
            <button
              v-for="f in fields"
              :key="f.id"
              class="field-btn"
              :class="{ active: activeField === f.id }"
              @click="selectField(f.id)"
            >
              <span class="field-btn__name">{{ f.name }}</span>
              <span class="field-btn__eq">{{ f.shortEq }}</span>
            </button>
          </div>
        </section>

        <!-- Equation card -->
        <section class="panel eq-card">
          <h2 class="panel__title">{{ currentField.name }}</h2>
          <div class="eq-block">
            <code>{{ currentField.equation }}</code>
          </div>
          <p class="eq-desc">{{ currentField.description }}</p>
          <div class="eq-tags">
            <span v-for="t in currentField.tags" :key="t" class="tag">{{ t }}</span>
          </div>
        </section>

        <!-- Parameters -->
        <section class="panel">
          <h2 class="panel__title">Parameters</h2>

          <label class="param">
            <span>Particles</span>
            <input type="range" v-model.number="params.count" min="50" max="800" step="50" @change="rebuild" />
            <span class="param__val">{{ params.count }}</span>
          </label>

          <label class="param">
            <span>Speed</span>
            <input type="range" v-model.number="params.speed" min="0.5" max="6" step="0.5" />
            <span class="param__val">{{ params.speed }}</span>
          </label>

          <label class="param">
            <span>Field scale</span>
            <input type="range" v-model.number="params.scale" min="10" max="60" step="5" @change="rebuild" />
            <span class="param__val">{{ params.scale }}</span>
          </label>

          <label class="param" v-if="currentField.hasTime">
            <span>Time speed</span>
            <input type="range" v-model.number="params.timeSpeed" min="0" max="0.05" step="0.002" />
            <span class="param__val">{{ params.timeSpeed.toFixed(3) }}</span>
          </label>

          <label class="param toggle">
            <span>Show arrows</span>
            <button
              class="toggle-btn"
              :class="{ on: params.showArrows }"
              @click="params.showArrows = !params.showArrows"
            >{{ params.showArrows ? 'ON' : 'OFF' }}</button>
          </label>

          <label class="param toggle">
            <span>Show trails</span>
            <button
              class="toggle-btn"
              :class="{ on: params.showTrails }"
              @click="params.showTrails = !params.showTrails"
            >{{ params.showTrails ? 'ON' : 'OFF' }}</button>
          </label>
        </section>

        <!-- Transport controls -->
        <section class="transport">
          <button class="btn btn--reset" @click="resetCanvas" title="Reset canvas">↺ Reset</button>
          <button class="btn btn--step" @click="stepOnce" :disabled="running" title="Step one frame">▷ Step</button>
          <button
            class="btn btn--play"
            :class="{ running }"
            @click="toggleRun"
          >
            <span v-if="!running">▶ Solve</span>
            <span v-else>⏸ Pause</span>
          </button>
        </section>

      </aside>

      <!-- RIGHT: canvas -->
      <main class="canvas-wrap">
        <div class="canvas-inner" ref="containerRef">
          <!-- p5 canvas injected here -->
        </div>
        <!-- Paused overlay -->
        <div class="overlay" v-if="!running">
          <div class="overlay__inner">
            <div class="overlay__icon">∇</div>
            <p>Field ready — press <strong>Solve</strong> to run</p>
          </div>
        </div>
      </main>

    </div>
  </div>
</template>

<script setup>
/**
 * FlowFieldLab.vue
 *
 * An interactive flow field laboratory.
 * Key design decisions:
 *   - p5 starts with p.noLoop() → completely frozen until user clicks Solve
 *   - Solve / Pause toggle calls p.loop() / p.noLoop()
 *   - Step button calls p.redraw() for single-frame advance
 *   - Field equations are pure functions (x, y, t) → {angle}
 *   - Arrow grid drawn directly on canvas when showArrows is true
 *   - Fully reactive: changing field or params rebuilds the sketch
 */
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import p5 from 'p5'

// ─── Field definitions ──────────────────────────────────────────────────────
// Each field is a function: (x, y, t, p) → angle in radians
// x, y are normalized [0..1], t is time
const FIELDS = [
  {
    id: 'perlin',
    name: 'Perlin Noise',
    shortEq: 'noise(x,y,t)·4π',
    equation: 'θ = noise(x·inc, y·inc, t) × 4π',
    description:
      'Smooth pseudo-random field generated by Ken Perlin\'s gradient noise. The z-axis (t) evolves the field over time, simulating turbulence. Classic starting point — continuous and differentiable everywhere.',
    tags: ['noise', 'stochastic', 'time-varying'],
    hasTime: true,
    fn: (x, y, t, p) => p.noise(x * 3, y * 3, t) * p.TWO_PI * 4,
  },
  {
    id: 'sine',
    name: 'Sine Wave',
    shortEq: 'sin(x)·cos(y)',
    equation: 'θ = sin(2πx) + cos(2πy)',
    description:
      'Superposition of horizontal and vertical sinusoids. Produces a regular lattice of vortices. A staple in fluid dynamics: this is the exact stream function for a periodic cellular flow used in mixing studies.',
    tags: ['periodic', 'deterministic', 'vortex'],
    hasTime: false,
    fn: (x, y, _t, p) => Math.sin(x * p.TWO_PI * 2) + Math.cos(y * p.TWO_PI * 2),
  },
  {
    id: 'radial',
    name: 'Radial / Spiral',
    shortEq: 'atan2(y,x) + r',
    equation: 'θ = atan2(cy−y, cx−x) + r·k',
    description:
      'Every particle orbits the canvas center with an outward spiral component. The angle is the polar coordinate of the particle\'s position plus a radial offset. Adjust speed to switch between pure orbit and expanding spiral.',
    tags: ['polar', 'deterministic', 'spiral'],
    hasTime: false,
    fn: (x, y, _t, p) => {
      const cx = 0.5, cy = 0.5
      const dx = x - cx, dy = y - cy
      const r  = Math.sqrt(dx * dx + dy * dy)
      return Math.atan2(dy, dx) + r * 6
    },
  },
  {
    id: 'curl',
    name: 'Curl Noise',
    shortEq: '∇×F(noise)',
    equation: 'F = curl(∇noise) = (∂N/∂y, −∂N/∂x)',
    description:
      'Divergence-free field derived by taking the 2D curl of a Perlin noise potential. Guaranteed to have zero divergence (incompressible), so particles never clump or spread — they flow like an ideal fluid.',
    tags: ['curl', 'divergence-free', 'fluid'],
    hasTime: true,
    fn: (x, y, t, p) => {
      const eps = 0.001
      const n  = (xi, yi) => p.noise(xi * 2, yi * 2, t * 0.5)
      const dNdy = (n(x, y + eps) - n(x, y - eps)) / (2 * eps)
      const dNdx = (n(x + eps, y) - n(x - eps, y)) / (2 * eps)
      return Math.atan2(dNdy, -dNdx)
    },
  },
  {
    id: 'electric',
    name: 'Electric Dipole',
    shortEq: 'E = q₊/r₊ − q₋/r₋',
    equation: 'F = k(r₊/|r₊|³ − r₋/|r₋|³)',
    description:
      'Superposition of two point charges — one positive at (0.35, 0.5) and one negative at (0.65, 0.5). The field lines are the classical electric dipole pattern, identical to a magnetic dipole and to irrotational potential flow around a cylinder.',
    tags: ['electrostatics', 'potential', 'physics'],
    hasTime: false,
    fn: (x, y) => {
      const charges = [{ px: 0.3, py: 0.5, q: 1 }, { px: 0.7, py: 0.5, q: -1 }]
      let fx = 0, fy = 0
      for (const c of charges) {
        const dx = x - c.px, dy = y - c.py
        const r2 = Math.max(dx * dx + dy * dy, 0.0004)
        const r  = Math.sqrt(r2)
        fx += c.q * dx / (r2 * r)
        fy += c.q * dy / (r2 * r)
      }
      return Math.atan2(fy, fx)
    },
  },
  {
    id: 'pendulum',
    name: 'Pendulum Phase',
    shortEq: "θ̈ = −sin(θ)",
    equation: "dθ/dt = ω,  dω/dt = −sin(θ)",
    description:
      'The vector field of the nonlinear pendulum ODE in phase space: x-axis = angle θ, y-axis = angular velocity ω. Closed loops are oscillations; the separatrix (the S-curve) is the boundary between libration and full rotation. This is how ODEs become flow fields.',
    tags: ['ODE', 'phase space', 'nonlinear'],
    hasTime: false,
    fn: (x, y) => {
      // x ∈ [0,1] → θ ∈ [-2π, 2π],  y ∈ [0,1] → ω ∈ [-4, 4]
      const theta = (x - 0.5) * 4 * Math.PI
      const omega = (y - 0.5) * 8
      // dθ/dt = ω,  dω/dt = -sin(θ)
      return Math.atan2(-Math.sin(theta), omega)
    },
  },
]

// ─── State ──────────────────────────────────────────────────────────────────
const activeField = ref('perlin')
const running     = ref(false)
const fps         = ref(0)
const containerRef = ref(null)

const params = ref({
  count:      300,
  speed:      2.5,
  scale:      20,
  timeSpeed:  0.008,
  showArrows: true,
  showTrails: true,
})

const currentField = computed(() => FIELDS.find(f => f.id === activeField.value))

// ─── p5 instance management ─────────────────────────────────────────────────
let p5Instance = null

function buildSketch() {
  if (p5Instance) {
    p5Instance.remove()
    p5Instance = null
  }
  running.value = false

  const field      = currentField.value
  const pSnap      = { ...params.value }

  p5Instance = new p5((p) => {
    let cols, rows
    let flowField = []
    let particles = []
    let t = 0

    // ── setup ──────────────────────────────────────────────────────
    p.setup = function () {
      const el  = containerRef.value
      const w   = el ? el.clientWidth  : 700
      const h   = el ? el.clientHeight : 500
      p.createCanvas(w, h)
      p.pixelDensity(Math.min(window.devicePixelRatio, 2))
      p.colorMode(p.HSB, 360, 100, 100, 100)

      rebuildField()
      spawnParticles()

      p.background(220, 15, 10)
      p.noLoop()            // ← PAUSED on start
    }

    function rebuildField() {
      cols = Math.floor(p.width  / pSnap.scale)
      rows = Math.floor(p.height / pSnap.scale)
      flowField = new Array(cols * rows)
      computeField()
    }

    function computeField() {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const nx    = c / cols       // normalized 0..1
          const ny    = r / rows
          const angle = field.fn(nx, ny, t, p)
          const v     = p5.Vector.fromAngle(angle)
          v.setMag(1)
          flowField[c + r * cols] = v
        }
      }
    }

    function spawnParticles() {
      particles = []
      for (let i = 0; i < pSnap.count; i++) {
        particles.push(makeParticle())
      }
    }

    function makeParticle() {
      const hue = p.random(360)
      return {
        pos:      p.createVector(p.random(p.width), p.random(p.height)),
        vel:      p5.Vector.random2D().mult(0.1),
        acc:      p.createVector(0, 0),
        prev:     null,
        hue,
        alpha:    p.random(60, 95),
        weight:   p.random(0.6, 1.6),
        maxSpeed: pSnap.speed * p.random(0.6, 1.4),
        life:     p.random(80, 300),
        maxLife:  0,
      }
    }

    // ── draw ───────────────────────────────────────────────────────
    p.draw = function () {
      // Fade trails
      if (params.value.showTrails) {
        p.fill(220, 15, 10, 12)
      } else {
        p.fill(220, 15, 10, 90)
      }
      p.noStroke()
      p.rect(0, 0, p.width, p.height)

      // Evolve time
      if (field.hasTime) {
        t += params.value.timeSpeed
        computeField()
      }

      // Draw arrow grid
      if (params.value.showArrows) drawArrows()

      // Update particles
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i]
        pt.maxSpeed = params.value.speed * 1.2

        followField(pt)
        updateParticle(pt)
        edgeWrap(pt)

        if (pt.prev) {
          const age = 1 - pt.life / 300
          p.stroke(pt.hue, 70, 95, pt.alpha * (1 - age * 0.5))
          p.strokeWeight(pt.weight)
          p.line(pt.pos.x, pt.pos.y, pt.prev.x, pt.prev.y)
        }
        pt.prev = pt.pos.copy()

        pt.life--
        if (pt.life <= 0) {
          particles[i] = makeParticle()
        }
      }

      fps.value = Math.round(p.frameRate())
    }

    function followField(pt) {
      const cx = Math.floor(pt.pos.x / pSnap.scale)
      const cy = Math.floor(pt.pos.y / pSnap.scale)
      const ci = p.constrain(cx + cy * cols, 0, flowField.length - 1)
      if (flowField[ci]) {
        const force = flowField[ci].copy()
        force.mult(0.5)
        pt.acc.add(force)
      }
    }

    function updateParticle(pt) {
      pt.vel.add(pt.acc)
      pt.vel.limit(pt.maxSpeed)
      pt.pos.add(pt.vel)
      pt.acc.mult(0)
    }

    function edgeWrap(pt) {
      if (pt.pos.x > p.width)  { pt.pos.x = 0;        pt.prev = null }
      if (pt.pos.x < 0)        { pt.pos.x = p.width;  pt.prev = null }
      if (pt.pos.y > p.height) { pt.pos.y = 0;        pt.prev = null }
      if (pt.pos.y < 0)        { pt.pos.y = p.height; pt.prev = null }
    }

    function drawArrows() {
      const step = pSnap.scale
      p.strokeWeight(0.7)
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = c + r * cols
          if (!flowField[idx]) continue
          const v   = flowField[idx]
          const x   = c * step + step / 2
          const y   = r * step + step / 2
          const len = step * 0.38

          // Arrow color = hue from angle
          const hue = p.degrees(Math.atan2(v.y, v.x) + Math.PI) // 0..360
          p.stroke(hue, 55, 85, 40)

          const ex  = x + v.x * len
          const ey  = y + v.y * len

          p.line(x, y, ex, ey)

          // Arrowhead
          const angle  = Math.atan2(v.y, v.x)
          const tipLen = len * 0.35
          p.line(
            ex, ey,
            ex - tipLen * Math.cos(angle - 0.5),
            ey - tipLen * Math.sin(angle - 0.5)
          )
          p.line(
            ex, ey,
            ex - tipLen * Math.cos(angle + 0.5),
            ey - tipLen * Math.sin(angle + 0.5)
          )
        }
      }
    }

    // ── expose controls ────────────────────────────────────────────
    p._runLoop   = () => p.loop()
    p._pauseLoop = () => p.noLoop()
    p._step      = () => p.redraw()
    p._reset     = () => {
      t = 0
      computeField()
      spawnParticles()
      p.background(220, 15, 10)
      if (!running.value) p.redraw()
    }

  }, containerRef.value)
}

// ─── Controls ───────────────────────────────────────────────────────────────
function toggleRun() {
  if (!p5Instance) return
  if (running.value) {
    p5Instance._pauseLoop()
    running.value = false
  } else {
    p5Instance._runLoop()
    running.value = true
  }
}

function stepOnce() {
  if (!p5Instance) return
  p5Instance._step()
}

function resetCanvas() {
  if (!p5Instance) return
  p5Instance._reset()
}

function rebuild() {
  buildSketch()
}

function selectField(id) {
  activeField.value = id
  buildSketch()
}

// ─── Lifecycle ───────────────────────────────────────────────────────────────
onMounted(() => {
  buildSketch()
})

onUnmounted(() => {
  if (p5Instance) {
    p5Instance.remove()
    p5Instance = null
  }
})

// Rebuild when field changes via watcher
watch(activeField, () => buildSketch())
</script>

<style scoped>
/* ── Base ──────────────────────────────────────────────────────────────────── */
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

.lab {
  --bg:         #0b0e15;
  --surface:    #121720;
  --surface2:   #1a2030;
  --border:     #232d40;
  --accent:     #4af0c4;      /* cool mint — not the default green */
  --accent2:    #7b6ef6;      /* soft violet for secondary */
  --text:       #d4dce8;
  --text-dim:   #5a6880;
  --radius:     6px;
  --font-mono:  'JetBrains Mono', 'Fira Mono', 'Cascadia Code', monospace;
  --font-ui:    'Inter', system-ui, sans-serif;

  font-family: var(--font-ui);
  background:  var(--bg);
  color:       var(--text);
  display:     flex;
  flex-direction: column;
  height:      100vh;
  min-height:  600px;
  overflow:    hidden;
}

/* ── Top bar ──────────────────────────────────────────────────────────────── */
.topbar {
  display:         flex;
  align-items:     center;
  justify-content: space-between;
  padding:         0.55rem 1.2rem;
  border-bottom:   1px solid var(--border);
  background:      var(--surface);
  flex-shrink:     0;
}
.topbar__title {
  display:     flex;
  align-items: baseline;
  gap:         0.65rem;
}
.topbar__tag {
  font-family: var(--font-mono);
  font-size:   0.95rem;
  color:       var(--accent);
  letter-spacing: 0.04em;
}
.topbar__title h1 {
  font-size:   0.95rem;
  font-weight: 500;
  color:       var(--text);
  letter-spacing: 0.01em;
}
.fps-badge {
  font-family: var(--font-mono);
  font-size:   0.72rem;
  color:       var(--text-dim);
  letter-spacing: 0.05em;
}

/* ── Layout ───────────────────────────────────────────────────────────────── */
.layout {
  display:   flex;
  flex:      1;
  overflow:  hidden;
}

/* ── Sidebar ──────────────────────────────────────────────────────────────── */
.sidebar {
  width:        270px;
  flex-shrink:  0;
  display:      flex;
  flex-direction: column;
  gap:          1px;
  overflow-y:   auto;
  background:   var(--border);
  border-right: 1px solid var(--border);
}
.sidebar::-webkit-scrollbar { width: 4px; }
.sidebar::-webkit-scrollbar-track { background: transparent; }
.sidebar::-webkit-scrollbar-thumb { background: var(--border); border-radius: 2px; }

.panel {
  background: var(--surface);
  padding:    0.85rem 1rem;
  display:    flex;
  flex-direction: column;
  gap:        0.6rem;
}
.panel__title {
  font-size:   0.68rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color:       var(--text-dim);
}

/* ── Field list ───────────────────────────────────────────────────────────── */
.field-list {
  display:        flex;
  flex-direction: column;
  gap:            3px;
}
.field-btn {
  background:    var(--surface2);
  border:        1px solid transparent;
  border-radius: var(--radius);
  padding:       0.45rem 0.7rem;
  cursor:        pointer;
  display:       flex;
  align-items:   center;
  justify-content: space-between;
  transition:    border-color 0.15s, background 0.15s;
  color:         var(--text);
  text-align:    left;
}
.field-btn:hover { border-color: var(--border); background: #1e2840; }
.field-btn.active {
  border-color: var(--accent);
  background:   rgba(74, 240, 196, 0.07);
}
.field-btn__name {
  font-size:  0.8rem;
  font-weight: 500;
}
.field-btn__eq {
  font-family: var(--font-mono);
  font-size:   0.65rem;
  color:       var(--text-dim);
}
.field-btn.active .field-btn__eq { color: var(--accent); }

/* ── Equation card ────────────────────────────────────────────────────────── */
.eq-card { gap: 0.55rem; }
.eq-block {
  background:    #0d1520;
  border:        1px solid var(--border);
  border-left:   3px solid var(--accent2);
  border-radius: var(--radius);
  padding:       0.55rem 0.75rem;
}
.eq-block code {
  font-family: var(--font-mono);
  font-size:   0.75rem;
  color:       #c9d8ff;
  white-space: pre-wrap;
  word-break:  break-all;
}
.eq-desc {
  font-size:   0.76rem;
  color:       #8899b4;
  line-height: 1.6;
}
.eq-tags { display: flex; flex-wrap: wrap; gap: 4px; }
.tag {
  background:    rgba(123, 110, 246, 0.15);
  border:        1px solid rgba(123, 110, 246, 0.3);
  border-radius: 20px;
  padding:       1px 8px;
  font-size:     0.65rem;
  color:         var(--accent2);
  font-family:   var(--font-mono);
  letter-spacing: 0.03em;
}

/* ── Params ───────────────────────────────────────────────────────────────── */
.param {
  display:     flex;
  align-items: center;
  gap:         0.5rem;
  font-size:   0.77rem;
  color:       #8899b4;
  cursor:      pointer;
}
.param > span:first-child { flex: 1; }
.param__val {
  font-family: var(--font-mono);
  font-size:   0.72rem;
  color:       var(--accent);
  min-width:   32px;
  text-align:  right;
}
input[type="range"] {
  -webkit-appearance: none;
  width:        90px;
  height:       3px;
  background:   var(--border);
  border-radius: 2px;
  outline:      none;
  cursor:       pointer;
}
input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  width:        12px;
  height:       12px;
  border-radius: 50%;
  background:   var(--accent);
  cursor:       pointer;
}
.param.toggle { }
.toggle-btn {
  padding:       2px 10px;
  border-radius: 20px;
  border:        1px solid var(--border);
  background:    var(--surface2);
  color:         var(--text-dim);
  font-size:     0.7rem;
  font-family:   var(--font-mono);
  cursor:        pointer;
  transition:    all 0.15s;
}
.toggle-btn.on {
  background:  rgba(74, 240, 196, 0.12);
  border-color: var(--accent);
  color:        var(--accent);
}

/* ── Transport ────────────────────────────────────────────────────────────── */
.transport {
  display:     flex;
  gap:         6px;
  padding:     0.85rem 1rem;
  background:  var(--surface);
  margin-top:  auto;
  border-top:  1px solid var(--border);
  flex-shrink: 0;
}
.btn {
  flex:          1;
  padding:       0.5rem 0;
  border-radius: var(--radius);
  font-size:     0.78rem;
  font-weight:   600;
  cursor:        pointer;
  border:        1px solid var(--border);
  background:    var(--surface2);
  color:         var(--text);
  letter-spacing: 0.03em;
  transition:    all 0.15s;
}
.btn:hover:not(:disabled) { background: #1e2840; }
.btn:disabled { opacity: 0.35; cursor: default; }
.btn--reset { color: var(--text-dim); }
.btn--step  { color: var(--accent2); border-color: rgba(123,110,246,0.3); }
.btn--play {
  background: rgba(74, 240, 196, 0.1);
  border-color: var(--accent);
  color:       var(--accent);
}
.btn--play.running {
  background:  rgba(240, 100, 74, 0.1);
  border-color: #f06e4a;
  color:        #f06e4a;
}

/* ── Canvas area ──────────────────────────────────────────────────────────── */
.canvas-wrap {
  flex:     1;
  position: relative;
  overflow: hidden;
  background: #0b0e15;
}
.canvas-inner {
  width:  100%;
  height: 100%;
}
.canvas-inner :deep(canvas) {
  display: block;
  width:   100% !important;
  height:  100% !important;
}

/* ── Paused overlay ───────────────────────────────────────────────────────── */
.overlay {
  position:        absolute;
  inset:           0;
  display:         flex;
  align-items:     center;
  justify-content: center;
  background:      rgba(11, 14, 21, 0.72);
  backdrop-filter: blur(2px);
  pointer-events:  none;
}
.overlay__inner {
  text-align: center;
  color:      var(--text-dim);
}
.overlay__icon {
  font-size:   3.5rem;
  color:       var(--accent);
  opacity:     0.25;
  line-height: 1;
  margin-bottom: 0.75rem;
  font-family: var(--font-mono);
}
.overlay__inner p {
  font-size:   0.85rem;
  letter-spacing: 0.03em;
}
.overlay__inner strong { color: var(--accent); font-weight: 600; }

/* ── Responsive ───────────────────────────────────────────────────────────── */
@media (max-width: 700px) {
  .layout { flex-direction: column; }
  .sidebar {
    width:      100%;
    max-height: 45vh;
    border-right: none;
    border-bottom: 1px solid var(--border);
  }
}
</style>