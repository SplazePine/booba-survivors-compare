// Booba Survivors — First Minute (Build 1: Newmann Game Engine)
// Strictly powered by 12 unmodified, book-identical Newmann Engine modules in ./vendor/
import { createLoop, mulberry32, lerp } from "./vendor/splazeloop.js";
import { createMath } from "./vendor/math-library.js";
import { createInput } from "./vendor/input-system.js";
import { createEvents } from "./vendor/event-system.js";
import { createHits } from "./vendor/hit-check.js";
import { createImpact } from "./vendor/weight-impact.js";
import { createEffects } from "./vendor/effects-system.js";
import { createLighting, createOrbitFireflies } from "./vendor/lighting-system.js";
import {
  contactShadow, hopOffset, breatheScale, swingCurve, drawPopups, clearFrame
} from "./vendor/sprite-system.js";
import { createCamera } from "./vendor/sidescroll-camera.js";
import { createAudio } from "./vendor/audio-system.js";
import { createToasts, escapeText } from "./vendor/ui-system-v3.1.js";

const VIEW_W = 1280, VIEW_H = 720;
const WORLD_W = 2048, WORLD_H = 2048;
const SURVIVE_SECONDS = 60;
const HZ = 60;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const params = new URLSearchParams(location.search);
const SEED = Number(params.get("seed") || 42);

const $ = (id) => document.getElementById(id);
const canvas = $("c");
const ctx = canvas.getContext("2d");

// 1. Math & RNG (Newmann math-library + splazeloop)
const M = createMath({ seed: SEED });
const rng = mulberry32(SEED);

// 2. Event Bus (Newmann event-system)
const bus = createEvents();

// 3. Input System (Newmann input-system)
const input = createInput([
  "action left KeyA ArrowLeft",
  "action right KeyD ArrowRight",
  "action up KeyW ArrowUp",
  "action down KeyS ArrowDown",
  "action pick1 Digit1",
  "action pick2 Digit2",
  "action pick3 Digit3",
  "action restart KeyR"
].join("\n"), { target: window });

// 4. Camera (Newmann sidescroll-camera)
const cam = createCamera({
  mode: "free",
  viewW: VIEW_W,
  viewH: VIEW_H,
  x: WORLD_W / 2,
  y: WORLD_H / 2,
  bounds: { x: 0, y: 0, w: WORLD_W, h: WORLD_H }
});

// 5. Hit-Check System (Newmann hit-check)
const hits = createHits();

// 6. Weight & Impact System (Newmann weight-impact)
const impact = createImpact({
  masses: { hero: 4, imp: 1, brute: 6 },
  rng: mulberry32(SEED + 101)
});

// 7. Particle Effects & Screen Shake (Newmann effects-system)
const fx = createEffects({
  seed: SEED + 202,
  cap: 700,
  presets: {
    slashSpark: { count: 10, speed: [90, 240], angle: [-3.14, 3.14], life: [0.22, 0.45], size: [2, 4.5], grow: -0.5, gravity: 40, drag: 3.5, alpha: 0.95, shape: "circle", color: ["#fff2c4", "#ff6b6b", "#d91636"] },
    bloodBurst: { count: 14, speed: [70, 210], angle: [-3.14, 3.14], life: [0.28, 0.55], size: [2.5, 5.5], grow: -0.3, gravity: 180, drag: 2.5, alpha: 0.92, shape: "circle", color: ["#ff455b", "#b80f28", "#690616"] },
    slamDust:   { count: 24, speed: [110, 310], angle: [-3.14, 3.14], life: [0.35, 0.72], size: [4, 9], grow: 1.5, gravity: 60, drag: 3.2, alpha: 0.85, shape: "circle", color: ["#ffb463", "#c97a40", "#6e4b3a"] },
    xpSparkle:  { count: 8, speed: [40, 120], angle: [-3.14, 3.14], life: [0.25, 0.5], size: [2, 4], grow: -0.4, gravity: -40, drag: 2.0, alpha: 0.95, shape: "circle", color: ["#c7fcff", "#5ce1ff", "#1ca0ff"] },
    brazierEmber: { count: 1, speed: [18, 52], angle: [-2.0, -1.14], life: [0.8, 1.5], size: [1.5, 3.2], grow: -0.2, gravity: -28, drag: 0.6, alpha: 0.9, shape: "circle", color: ["#fff3b0", "#ffae42", "#ff5e2b"] }
  }
});

// 8. Dynamic 2D Lighting & Orbit Fireflies (Newmann lighting-system)
const lighting = createLighting(ctx, { width: VIEW_W, height: VIEW_H });
lighting.ambient("#12081c", 0.42);
const soulMotes = createOrbitFireflies({
  count: 24,
  width: WORLD_W,
  height: WORLD_H,
  seed: SEED + 303
});

// 9. Procedural Audio System (Newmann audio-system)
const audio = createAudio({
  spec: [
    "sound slash tone 280->110 0.09 gain 0.14 wave sawtooth",
    "sound hit tone 150->55 0.08 gain 0.18 wave triangle",
    "sound xp tone 680->980 0.07 gain 0.11 wave sine",
    "sound levelup tone 440->880 0.25 gain 0.18 wave triangle",
    "sound slam tone 95->32 0.24 gain 0.25 wave sawtooth",
    "sound hurt tone 190->70 0.14 gain 0.20 wave square"
  ].join("\n")
});
window.addEventListener("pointerdown", () => { try { audio.unlock(); } catch {} }, { once: true });
window.addEventListener("keydown", () => { try { audio.unlock(); } catch {} }, { once: true });

// 10. Toast System (Newmann ui-system-v3.1)
const toasts = createToasts({ max: 3, ttl: 2.8 });

// Load all 20 Booba Survivors art assets
const ASSET_FILES = {
  ground: "assets/ground_tile_1024.png",
  hero: "assets/hero_strip_8x768.png",
  blade: "assets/crimson-blade-v4-nobg.png",
  imp: "assets/imp_hop_4x256.png",
  brute: "assets/brute_hop_4x384.png",
  hitBurst: "assets/fx_hit_burst_4x256.png",
  slamCrack: "assets/fx_slam_crack_512.png",
  gem: "assets/gem_xp_128.png",
  decalRune: "assets/decal_rune_circle_512.png",
  decalCrack: "assets/decal_crack_512.png",
  decalBones: "assets/decal_bones_512.png",
  decalBlood: "assets/decal_blood_512.png",
  propGate: "assets/prop_dark_gate_512x512.png",
  propBrazier: "assets/prop_brazier_256x512.png",
  propPillar: "assets/prop_pillar_512x768.png",
  propStatue: "assets/prop_whole_statue_512x768.png",
  propBroken: "assets/prop_broken_statue_512x768.png",
  propUrn: "assets/prop_urn_256x256.png",
  cardFrame: "assets/ui_card_frame_512x768.png",
  deathPlate: "assets/ui_death_plate_1024x640.png"
};

const IMG = {};
function loadAssets() {
  return Promise.all(Object.entries(ASSET_FILES).map(([key, src]) => new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => { IMG[key] = im; resolve(); };
    im.onerror = () => reject(new Error("Failed to load " + src));
    im.src = src;
  })));
}

// Identical Seal Court Arena layout (shared with Godot 4.8 build)
const DECALS = [
  { img: "decalRune", x: 1024, y: 1024, w: 360, h: 360, alpha: 0.78 },
  { img: "decalCrack", x: 830, y: 920, w: 200, h: 200, alpha: 0.65 },
  { img: "decalCrack", x: 1220, y: 1140, w: 220, h: 220, alpha: 0.65 },
  { img: "decalBones", x: 910, y: 1210, w: 150, h: 150, alpha: 0.8 },
  { img: "decalBones", x: 1170, y: 830, w: 140, h: 140, alpha: 0.75 },
  { img: "decalBlood", x: 1090, y: 960, w: 165, h: 165, alpha: 0.7 },
  { img: "decalBlood", x: 950, y: 1085, w: 150, h: 150, alpha: 0.62 }
];

const PROPS = [
  { img: "propGate", x: 1024, y: 520, w: 280, h: 280, shadowR: 95 },
  { img: "propBrazier", x: 760, y: 760, w: 96, h: 192, shadowR: 36, light: true },
  { img: "propBrazier", x: 1288, y: 760, w: 96, h: 192, shadowR: 36, light: true },
  { img: "propBrazier", x: 760, y: 1288, w: 96, h: 192, shadowR: 36, light: true },
  { img: "propBrazier", x: 1288, y: 1288, w: 96, h: 192, shadowR: 36, light: true },
  { img: "propPillar", x: 560, y: 620, w: 150, h: 225, shadowR: 54 },
  { img: "propPillar", x: 1488, y: 620, w: 150, h: 225, shadowR: 54 },
  { img: "propPillar", x: 560, y: 1420, w: 150, h: 225, shadowR: 54 },
  { img: "propPillar", x: 1488, y: 1420, w: 150, h: 225, shadowR: 54 },
  { img: "propStatue", x: 680, y: 1024, w: 145, h: 218, shadowR: 50 },
  { img: "propBroken", x: 1368, y: 1024, w: 145, h: 218, shadowR: 50 },
  { img: "propUrn", x: 630, y: 690, w: 72, h: 72, shadowR: 26 },
  { img: "propUrn", x: 1410, y: 690, w: 72, h: 72, shadowR: 26 },
  { img: "propUrn", x: 880, y: 560, w: 72, h: 72, shadowR: 26 },
  { img: "propUrn", x: 1168, y: 560, w: 72, h: 72, shadowR: 26 }
];

const UPGRADES = [
  { id: "haste", name: "Crimson Haste", desc: "-18% Slash Cooldown\nFaster Crimson Blade sweeps", icon: "assets/crimson-blade-v4-nobg.png" },
  { id: "cleave", name: "Giant Cleave", desc: "+22% Blade Reach\n+10 Slash Damage", icon: "assets/fx_hit_burst_4x256.png" },
  { id: "stride", name: "Shadow Stride", desc: "+18% Move Speed\n+25 HP Restored", icon: "assets/gem_xp_128.png" }
];

let state = null;
let heroLightNode = null;
const brazierLightNodes = [];

function makeEntityBounds(ent) {
  ent.bounds = () => ({ x: ent.x - ent.r, y: ent.y - ent.r, w: ent.r * 2, h: ent.r * 2 });
  return ent;
}

function resetGame() {
  hits.clear();
  impact.reset();
  fx.clear();
  lighting.clear();
  toasts.clear();
  brazierLightNodes.length = 0;

  const hero = makeEntityBounds({
    id: "hero", kind: "hero", x: WORLD_W / 2, y: WORLD_H / 2, vx: 0, vy: 0, r: 26,
    facing: 1, hp: 100, maxHp: 100, speed: 250,
    xp: 0, xpNext: 45, level: 1, kills: 0,
    slashCd: 1.1, slashTimer: 0.35, slashRange: 165, slashDmg: 24,
    swingAnim: 0, swingAngle: 0, invuln: 0, flash: 0, runPhase: 0, removed: false,
    ranks: { haste: 0, cleave: 0, stride: 0 }
  });

  hits.add(hero, { tag: "hero" });
  impact.add(hero, { mass: "hero" });

  heroLightNode = { x: hero.x, y: hero.y - 24 };
  lighting.add(heroLightNode, { radius: 260, color: "#ff9b6a", strength: 0.72, flicker: 0.05 });

  for (const p of PROPS) {
    if (p.light) {
      const node = { x: p.x, y: p.y - 68 };
      brazierLightNodes.push({ node, prop: p });
      lighting.add(node, { radius: 310, color: "#ff8c3a", strength: 0.92, flicker: 0.14 });
    }
  }

  state = {
    elapsed: 0,
    phase: "playing",
    hero,
    enemies: [],
    gems: [],
    slashes: [],
    hitBursts: [],
    slamCracks: [],
    popups: [],
    impSpawnTimer: 0.4,
    bruteSpawnTimer: 25.0,
    bruteAnnounced: false,
    brazierEmberTimer: 0,
    nextId: 1
  };

  cam.jumpTo(hero.x, hero.y);
  $("levelUpOverlay").classList.remove("show");
  $("endOverlay").classList.remove("show");
  toasts.push("SURVIVE 60 SECONDS IN THE SEAL COURT");
  updateHud();
}

// Wire Event Bus listeners (Newmann event-system)
bus.on("enemy:killed", ({ enemy }) => {
  state.hero.kills++;
  fx.burst("bloodBurst", { x: enemy.x, y: enemy.y - 16 });
  spawnGem(enemy.x, enemy.y, enemy.kind === "brute" ? 45 : 15);
  state.popups.push({ x: enemy.x, y: enemy.y - 44, text: enemy.kind === "brute" ? "+45 XP" : "+15 XP", color: "#7ceeff", age: 0, life: 0.75 });
});

bus.on("player:hit", ({ dmg }) => {
  fx.shake(0.32);
  fx.flash("#ff1e38", 0.18);
  try { audio.play("hurt"); } catch {}
  state.popups.push({ x: state.hero.x, y: state.hero.y - 54, text: "-" + dmg, color: "#ff5c6e", age: 0, life: 0.7 });
});

bus.on("brute:slam", ({ x, y }) => {
  state.slamCracks.push({ x, y, age: 0, life: 3.5 });
  fx.burst("slamDust", { x, y });
  fx.shake(0.55);
  try { audio.play("slam"); } catch {}
});

bus.on("wave:brute", () => {
  toasts.push("WAVE 2: CRIMSON BRUTES ENTER THE COURT!");
  fx.shake(0.25);
});

bus.on("player:levelup", ({ level }) => {
  state.phase = "levelup";
  try { audio.play("levelup"); } catch {}
  showLevelUpModal(level);
});

bus.on("run:end", ({ victory }) => {
  state.phase = victory ? "victory" : "defeat";
  const titleEl = $("endTitle");
  titleEl.textContent = victory ? "FIRST MINUTE SURVIVED!" : "FALLEN IN THE COURT";
  titleEl.className = victory ? "" : "defeat";
  $("endStats").innerHTML =
    "Time: <b>" + formatTime(state.elapsed) + " / 01:00</b><br>" +
    "Level Reached: <b>" + state.hero.level + "</b> &middot; Enemies Slain: <b>" + state.hero.kills + "</b><br>" +
    "Engine: <b>Newmann Game Engine</b> (12 Book Modules)";
  $("endOverlay").classList.add("show");
});

function spawnEnemy(kind) {
  const angle = rng() * M.TAU;
  const dist = 540 + rng() * 140;
  const x = clamp(state.hero.x + Math.cos(angle) * dist, 120, WORLD_W - 120);
  const y = clamp(state.hero.y + Math.sin(angle) * dist, 120, WORLD_H - 120);
  const isBrute = kind === "brute";
  const enemy = makeEntityBounds({
    id: kind + "_" + (state.nextId++),
    kind,
    x, y, vx: 0, vy: 0,
    r: isBrute ? 36 : 22,
    hp: isBrute ? 110 : 30,
    maxHp: isBrute ? 110 : 30,
    speed: isBrute ? 82 : 126,
    dmg: isBrute ? 18 : 8,
    facing: 1,
    animPhase: rng() * 4,
    flash: 0,
    slamCd: 2.2,
    removed: false
  });
  hits.add(enemy, { tag: "enemy" });
  impact.add(enemy, { mass: isBrute ? "brute" : "imp" });
  state.enemies.push(enemy);
}

function spawnGem(x, y, value) {
  const gem = makeEntityBounds({
    id: "gem_" + (state.nextId++),
    x, y, r: 16, value, age: 0, removed: false
  });
  hits.add(gem, { tag: "gem" });
  state.gems.push(gem);
}

function performSlash() {
  const h = state.hero;
  let best = null, bestD = Infinity;
  for (const e of state.enemies) {
    const d = Math.hypot(e.x - h.x, e.y - h.y);
    if (d < bestD) { bestD = d; best = e; }
  }
  const angle = best ? Math.atan2(best.y - h.y, best.x - h.x) : (h.facing >= 0 ? 0 : M.PI);
  h.facing = Math.cos(angle) >= 0 ? 1 : -1;
  h.swingAnim = 0.28;
  h.swingAngle = angle;

  state.slashes.push({ x: h.x, y: h.y - 16, angle, range: h.slashRange, age: 0, life: 0.22 });
  fx.burst("slashSpark", { x: h.x + Math.cos(angle) * 58, y: h.y - 14 + Math.sin(angle) * 58 });
  try { audio.play("slash"); } catch {}

  let hitAny = false;
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const e = state.enemies[i];
    const dx = e.x - h.x, dy = e.y - h.y;
    const dist = Math.hypot(dx, dy);
    if (dist > h.slashRange + e.r) continue;
    let diff = Math.atan2(dy, dx) - angle;
    while (diff > M.PI) diff -= M.TAU;
    while (diff < -M.PI) diff += M.TAU;
    if (Math.abs(diff) > 1.25 && dist > 64) continue;

    hitAny = true;
    e.hp -= h.slashDmg;
    e.flash = 0.14;
    const nx = dist > 0.01 ? dx / dist : h.facing;
    const ny = dist > 0.01 ? dy / dist : 0;

    impact.hit(h, e, { dir: { x: nx, y: ny }, force: 260 });
    const kb = e.kind === "brute" ? 130 : 280;
    e.vx += nx * kb;
    e.vy += ny * kb;

    state.hitBursts.push({ x: e.x, y: e.y - 18, age: 0, life: 0.22, scale: e.kind === "brute" ? 1.2 : 0.9 });
    state.popups.push({ x: e.x + (rng() - 0.5) * 18, y: e.y - 36, text: String(h.slashDmg), color: "#ffe999", age: 0, life: 0.55 });

    if (e.hp <= 0) {
      e.removed = true;
      hits.remove(e);
      impact.remove(e);
      state.enemies.splice(i, 1);
      bus.emit("enemy:killed", { enemy: e });
    }
  }

  if (hitAny) {
    fx.shake(0.14);
    try { audio.play("hit"); } catch {}
  }
}

function showLevelUpModal(level) {
  $("levelUpTitle").textContent = "LEVEL " + level + " REACHED!";
  const row = $("cardRow");
  row.innerHTML = "";
  UPGRADES.forEach((u, idx) => {
    const rank = state.hero.ranks[u.id] || 0;
    const card = document.createElement("div");
    card.className = "upgCard";
    card.innerHTML =
      '<div class="upgKey">PRESS ' + (idx + 1) + '</div>' +
      '<img class="upgIcon" src="' + u.icon + '" alt="">' +
      '<div class="upgName">' + escapeText(u.name) + '</div>' +
      '<div class="upgDesc">' + escapeText(u.desc).replace(/\n/g, "<br>") + '</div>' +
      '<div class="upgRank">RANK ' + rank + ' &rarr; ' + (rank + 1) + '</div>';
    card.onclick = () => applyUpgrade(u.id);
    row.appendChild(card);
  });
  $("levelUpOverlay").classList.add("show");
}

function applyUpgrade(id) {
  if (state.phase !== "levelup") return;
  const h = state.hero;
  h.ranks[id] = (h.ranks[id] || 0) + 1;
  if (id === "haste") {
    h.slashCd = Math.max(0.35, h.slashCd * 0.82);
    toasts.push("CRIMSON HASTE! Slash cooldown " + h.slashCd.toFixed(2) + "s");
  } else if (id === "cleave") {
    h.slashRange = Math.round(h.slashRange * 1.22);
    h.slashDmg += 10;
    toasts.push("GIANT CLEAVE! Damage " + h.slashDmg + " / Reach " + h.slashRange);
  } else if (id === "stride") {
    h.speed = Math.round(h.speed * 1.18);
    h.hp = Math.min(h.maxHp, h.hp + 25);
    toasts.push("SHADOW STRIDE! Speed " + h.speed + " & +25 HP");
  }
  $("levelUpOverlay").classList.remove("show");
  state.phase = "playing";
  updateHud();
}

function stepGameplay(dt) {
  if (state.phase === "levelup") {
    if (input.pressed("pick1")) applyUpgrade("haste");
    else if (input.pressed("pick2")) applyUpgrade("cleave");
    else if (input.pressed("pick3")) applyUpgrade("stride");
    return;
  }
  if (state.phase !== "playing") {
    if (input.pressed("restart")) resetGame();
    return;
  }
  if (input.pressed("restart")) { resetGame(); return; }

  const h = state.hero;
  state.elapsed = Math.min(SURVIVE_SECONDS, state.elapsed + dt);
  if (state.elapsed >= SURVIVE_SECONDS) {
    bus.emit("run:end", { victory: true });
    return;
  }

  const mx = (input.down("right") ? 1 : 0) - (input.down("left") ? 1 : 0);
  const my = (input.down("down") ? 1 : 0) - (input.down("up") ? 1 : 0);
  const moveVec = M.vec2(mx, my);
  const len = Math.hypot(moveVec[0], moveVec[1]);
  if (len > 0.01) {
    h.vx = (moveVec[0] / len) * h.speed;
    h.vy = (moveVec[1] / len) * h.speed;
    h.x = clamp(h.x + h.vx * dt, 100, WORLD_W - 100);
    h.y = clamp(h.y + h.vy * dt, 100, WORLD_H - 100);
    if (Math.abs(h.vx) > 8 && h.swingAnim <= 0) h.facing = h.vx >= 0 ? 1 : -1;
    h.runPhase += dt * 9.5;
  } else {
    h.vx = 0; h.vy = 0;
  }

  if (h.invuln > 0) h.invuln = Math.max(0, h.invuln - dt);
  if (h.flash > 0) h.flash = Math.max(0, h.flash - dt);
  if (h.swingAnim > 0) h.swingAnim = Math.max(0, h.swingAnim - dt);

  // Auto-attack Crimson Blade
  h.slashTimer -= dt;
  if (h.slashTimer <= 0) {
    h.slashTimer = h.slashCd;
    performSlash();
  }

  // Wave Spawning (0:00-1:00 Imps ramp; 0:25-1:00 Brutes join)
  state.impSpawnTimer -= dt;
  if (state.impSpawnTimer <= 0 && state.enemies.length < 48) {
    spawnEnemy("imp");
    const t = state.elapsed / SURVIVE_SECONDS;
    state.impSpawnTimer = lerp(1.25, 0.55, t);
  }
  if (state.elapsed >= 25) {
    if (!state.bruteAnnounced) {
      state.bruteAnnounced = true;
      bus.emit("wave:brute", {});
      spawnEnemy("brute");
      state.bruteSpawnTimer = 4.2;
    } else {
      state.bruteSpawnTimer -= dt;
      if (state.bruteSpawnTimer <= 0 && state.enemies.length < 52) {
        spawnEnemy("brute");
        state.bruteSpawnTimer = lerp(4.4, 2.8, (state.elapsed - 25) / 35);
      }
    }
  }

  // Update Enemies
  for (const e of state.enemies) {
    const dx = h.x - e.x, dy = h.y - e.y;
    const dist = Math.hypot(dx, dy) || 1;
    const tx = (dx / dist) * e.speed;
    const ty = (dy / dist) * e.speed;
    e.vx = lerp(e.vx, tx, Math.min(1, dt * 6));
    e.vy = lerp(e.vy, ty, Math.min(1, dt * 6));
    e.x = clamp(e.x + e.vx * dt, 80, WORLD_W - 80);
    e.y = clamp(e.y + e.vy * dt, 80, WORLD_H - 80);
    e.facing = dx >= 0 ? 1 : -1;
    e.animPhase += dt * (e.kind === "brute" ? 5.2 : 8.0);
    if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);

    if (e.kind === "brute") {
      e.slamCd -= dt;
      if (e.slamCd <= 0 && dist < 155) {
        e.slamCd = 3.6;
        bus.emit("brute:slam", { x: e.x, y: e.y + 10 });
        if (dist < 115 && h.invuln <= 0) {
          h.hp = Math.max(0, h.hp - e.dmg);
          h.invuln = 0.65; h.flash = 0.22;
          bus.emit("player:hit", { dmg: e.dmg });
        }
      }
    }

    if (h.invuln <= 0 && hits.overlaps(h, e)) {
      h.hp = Math.max(0, h.hp - e.dmg);
      h.invuln = 0.55;
      h.flash = 0.2;
      impact.hit(e, h, { dir: { x: dx / dist, y: dy / dist }, force: 180 });
      bus.emit("player:hit", { dmg: e.dmg });
      if (h.hp <= 0) {
        bus.emit("run:end", { victory: false });
        return;
      }
    }
  }

  // Update XP Gems
  for (let i = state.gems.length - 1; i >= 0; i--) {
    const g = state.gems[i];
    g.age += dt;
    const dx = h.x - g.x, dy = h.y - g.y;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist < 155) {
      const pull = 340 + (155 - dist) * 2.2;
      g.x += (dx / dist) * pull * dt;
      g.y += (dy / dist) * pull * dt;
    }
    if (dist < 34 || hits.overlaps(h, g)) {
      g.removed = true;
      hits.remove(g);
      state.gems.splice(i, 1);
      h.xp += g.value;
      fx.burst("xpSparkle", { x: h.x, y: h.y - 16 });
      try { audio.play("xp"); } catch {}
      if (h.xp >= h.xpNext) {
        h.xp -= h.xpNext;
        h.level++;
        h.xpNext = Math.round(h.xpNext * 1.45 + 15);
        bus.emit("player:levelup", { level: h.level });
        break;
      }
    }
  }

  // Transient FX
  for (let i = state.slashes.length - 1; i >= 0; i--) {
    state.slashes[i].age += dt;
    if (state.slashes[i].age >= state.slashes[i].life) state.slashes.splice(i, 1);
  }
  for (let i = state.hitBursts.length - 1; i >= 0; i--) {
    state.hitBursts[i].age += dt;
    if (state.hitBursts[i].age >= state.hitBursts[i].life) state.hitBursts.splice(i, 1);
  }
  for (let i = state.slamCracks.length - 1; i >= 0; i--) {
    state.slamCracks[i].age += dt;
    if (state.slamCracks[i].age >= state.slamCracks[i].life) state.slamCracks.splice(i, 1);
  }
  for (let i = state.popups.length - 1; i >= 0; i--) {
    state.popups[i].age += dt;
    if (state.popups[i].age >= state.popups[i].life) state.popups.splice(i, 1);
  }

  state.brazierEmberTimer -= dt;
  if (state.brazierEmberTimer <= 0) {
    state.brazierEmberTimer = 0.08;
    for (const b of brazierLightNodes) {
      fx.burst("brazierEmber", { x: b.prop.x + (rng() - 0.5) * 16, y: b.prop.y - 78 });
    }
  }

  // Step all Newmann Engine subsystems
  hits.update(dt);
  impact.update(dt);
  fx.step(dt);
  toasts.tick(dt);
  cam.pan((h.x - cam.x) * Math.min(1, dt * 8), (h.y - cam.y) * Math.min(1, dt * 8));
  heroLightNode.x = h.x;
  heroLightNode.y = h.y - 24;
  lighting.update(dt);
  updateHud();
}

function formatTime(sec) {
  const s = Math.floor(sec);
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}

function updateHud() {
  const h = state.hero;
  $("hpFill").style.width = Math.max(0, (h.hp / h.maxHp) * 100) + "%";
  $("hpText").textContent = Math.ceil(h.hp) + " / " + h.maxHp;
  $("xpBarFill").style.width = Math.min(100, (h.xp / h.xpNext) * 100) + "%";
  $("lvlVal").textContent = String(h.level);
  $("killVal").textContent = String(h.kills);
  $("dpsVal").textContent = h.slashCd.toFixed(2) + "s";
  $("timer").textContent = formatTime(state.elapsed);
  $("waveLabel").textContent = state.elapsed >= 25
    ? "SEAL COURT · WAVE 2: IMPS + BRUTES"
    : "SEAL COURT · WAVE 1: IMPS";

  const tWrap = $("toasts");
  const ts = toasts.state();
  tWrap.innerHTML = ts && ts.visible && ts.text
    ? '<div class="toast">' + escapeText(ts.text) + '</div>'
    : "";
}

function renderFrame() {
  clearFrame(ctx, VIEW_W, VIEW_H, "#0d0812");

  const shake = fx.offset();
  const camX = clamp(cam.x - VIEW_W / 2, 0, WORLD_W - VIEW_W) + shake.x;
  const camY = clamp(cam.y - VIEW_H / 2, 0, WORLD_H - VIEW_H) + shake.y;

  ctx.save();
  ctx.translate(-camX, -camY);

  // 1. Tiled 2048x2048 Seal Court floor
  for (let gx = 0; gx < WORLD_W; gx += 1024) {
    for (let gy = 0; gy < WORLD_H; gy += 1024) {
      ctx.drawImage(IMG.ground, gx, gy, 1024, 1024);
    }
  }

  // 2. Floor decals
  for (const d of DECALS) {
    ctx.save();
    ctx.globalAlpha = d.alpha;
    ctx.drawImage(IMG[d.img], d.x - d.w / 2, d.y - d.h / 2, d.w, d.h);
    ctx.restore();
  }

  // 3. Brute slam cracks
  for (const sc of state.slamCracks) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - sc.age / sc.life) * 0.9;
    ctx.drawImage(IMG.slamCrack, sc.x - 110, sc.y - 110, 220, 220);
    ctx.restore();
  }

  // 4. XP Gems
  for (const g of state.gems) {
    const bob = Math.sin(g.age * 5.5) * 4;
    contactShadow(ctx, g.x, g.y + 8, 12, 0.45);
    ctx.drawImage(IMG.gem, g.x - 18, g.y - 18 + bob, 36, 36);
  }

  // 5. Y-Sorted Renderables
  const drawables = [];
  for (const p of PROPS) drawables.push({ y: p.y, kind: "prop", obj: p });
  for (const e of state.enemies) drawables.push({ y: e.y, kind: "enemy", obj: e });
  drawables.push({ y: state.hero.y, kind: "hero", obj: state.hero });
  drawables.sort((a, b) => a.y - b.y);

  const feel = impact.feel();
  const squashMap = new Map(feel.squashes.map(s => [s.thing, s]));

  for (const item of drawables) {
    if (item.kind === "prop") {
      const p = item.obj;
      contactShadow(ctx, p.x, p.y + 6, p.shadowR, 0.42);
      ctx.drawImage(IMG[p.img], p.x - p.w / 2, p.y - p.h + 24, p.w, p.h);
    } else if (item.kind === "enemy") {
      const e = item.obj;
      const isBrute = e.kind === "brute";
      const sheet = isBrute ? IMG.brute : IMG.imp;
      const fw = isBrute ? 384 : 256;
      const frame = Math.floor(e.animPhase) % 4;
      const dw = isBrute ? 132 : 84;
      const hop = hopOffset(e.animPhase * 0.5, isBrute ? 8 : 11);
      const sq = squashMap.get(e);
      contactShadow(ctx, e.x, e.y + 8, isBrute ? 34 : 20, 0.48);
      ctx.save();
      ctx.translate(e.x, e.y + hop);
      ctx.scale(e.facing * (sq ? sq.sx : 1), sq ? sq.sy : 1);
      if (e.flash > 0) ctx.filter = "brightness(2.4)";
      ctx.drawImage(sheet, frame * fw, 0, fw, fw, -dw / 2, -dw + 16, dw, dw);
      ctx.restore();

      if (e.hp < e.maxHp) {
        const bw = isBrute ? 64 : 40;
        ctx.fillStyle = "rgba(0,0,0,0.7)";
        ctx.fillRect(e.x - bw / 2, e.y - dw + 4, bw, 6);
        ctx.fillStyle = "#e8324b";
        ctx.fillRect(e.x - bw / 2 + 1, e.y - dw + 5, (bw - 2) * Math.max(0, e.hp / e.maxHp), 4);
      }
    } else if (item.kind === "hero") {
      const h = item.obj;
      const moving = Math.hypot(h.vx, h.vy) > 5;
      let frame = 0;
      if (h.swingAnim > 0) {
        const p = 1 - h.swingAnim / 0.28;
        frame = 4 + Math.min(3, Math.floor(p * 4));
      } else if (moving) {
        frame = Math.floor(h.runPhase) % 4;
      }
      const breathe = breatheScale(state.elapsed * 3.2, 0.025);
      const sq = squashMap.get(h);
      contactShadow(ctx, h.x, h.y + 10, 30, 0.52);
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.scale(h.facing * (sq ? sq.sx : 1), (sq ? sq.sy : 1) * breathe);
      if (h.flash > 0) ctx.filter = "brightness(2.5)";
      ctx.drawImage(IMG.hero, frame * 768, 0, 768, 768, -74, -124, 148, 148);
      ctx.restore();
    }
  }

  // 6. Crimson Blade Sweeps (Newmann swingCurve)
  for (const s of state.slashes) {
    const p = s.age / s.life;
    const sweep = (swingCurve(p) - 0.5) * 2.1;
    const ang = s.angle + sweep;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.beginPath();
    ctx.arc(0, 0, s.range * 0.78, s.angle - 1.05, s.angle + 1.05);
    ctx.strokeStyle = "rgba(255, 52, 78, " + ((1 - p) * 0.72).toFixed(2) + ")";
    ctx.lineWidth = 22 * (1 - p * 0.5);
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.rotate(ang + M.PI * 0.25);
    ctx.globalAlpha = 1 - p * 0.65;
    const bSize = Math.min(130, s.range * 0.72);
    ctx.drawImage(IMG.blade, 18, -bSize * 0.5, bSize, bSize);
    ctx.restore();
  }

  // 7. Hit Burst 4-frame sprites
  for (const hb of state.hitBursts) {
    const f = Math.min(3, Math.floor((hb.age / hb.life) * 4));
    const sz = 96 * hb.scale;
    ctx.drawImage(IMG.hitBurst, f * 256, 0, 256, 256, hb.x - sz / 2, hb.y - sz / 2, sz, sz);
  }

  // 8. Newmann Particle Effects
  fx.draw(ctx, { x: camX, y: camY, w: VIEW_W, h: VIEW_H });

  // 9. Newmann Dynamic 2D Lighting + Orbit Fireflies
  lighting.draw();
  soulMotes.draw(ctx, state.elapsed);

  // 10. Newmann Sprite-System Popups
  drawPopups(ctx, state.popups, { font: "bold 19px Georgia, serif" });

  ctx.restore();

  if (fx.flashAlpha() > 0.01) {
    ctx.save();
    ctx.fillStyle = "rgba(255, 30, 56, " + (fx.flashAlpha() * 0.45).toFixed(3) + ")";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.restore();
  }
}

loadAssets().then(() => {
  resetGame();
  const loop = createLoop({ hz: HZ, maxSteps: 6, seed: SEED, visibility: null });
  loop.on("input", () => input.step());
  loop.on("logic", (e) => stepGameplay(e.dt));
  loop.on("render", () => renderFrame());
  loop.start();
}).catch((err) => {
  console.error("[booba-newmann] fatal:", err);
  document.body.innerHTML = "<pre style='color:#ff6b6b;padding:24px'>" + err.stack + "</pre>";
});

$("restartBtn").onclick = () => resetGame();
