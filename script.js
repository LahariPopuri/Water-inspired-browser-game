/* ═══════════════════════════════════════════════
   WATER DROP RESCUE — script.js
   Upgraded: Difficulty modes, Sound FX, Milestones
═══════════════════════════════════════════════ */

"use strict";

/* ── DOM References ─────────────────────────── */
const screens = {
  start : document.getElementById("screen-start"),
  game  : document.getElementById("screen-game"),
  end   : document.getElementById("screen-end"),
};

const btnStart        = document.getElementById("btn-start");
const btnAgain        = document.getElementById("btn-again");
const gameArea        = document.getElementById("game-area");
const bucket          = document.getElementById("bucket");
const scoreEl         = document.getElementById("score");
const timerEl         = document.getElementById("timer");
const livesEl         = document.getElementById("lives");
const hudDiff         = document.getElementById("hud-diff");
const finalScore      = document.getElementById("final-score");
const resultTitle     = document.getElementById("result-title");
const resultMsg       = document.getElementById("result-msg");
const resultIcon      = document.getElementById("result-icon");
const milestoneOverlay = document.getElementById("milestone-overlay");
const milestoneIcon   = document.getElementById("milestone-icon");
const milestoneText   = document.getElementById("milestone-text");
const milestonesReached = document.getElementById("milestones-reached");

/* ── Difficulty Presets ─────────────────────── */
const DIFFICULTIES = {
  easy: {
    label        : "Easy",
    gameDuration : 45,
    spawnInterval: 1200,
    dropSpeedMin : 1.0,
    dropSpeedMax : 1.8,
    cleanRatio   : 0.75,   // 75% clean drops
    winScore     : 150,
  },
  normal: {
    label        : "Normal",
    gameDuration : 30,
    spawnInterval: 900,
    dropSpeedMin : 1.4,
    dropSpeedMax : 2.8,
    cleanRatio   : 0.62,
    winScore     : 200,
  },
  hard: {
    label        : "Hard",
    gameDuration : 20,
    spawnInterval: 600,
    dropSpeedMin : 2.2,
    dropSpeedMax : 4.0,
    cleanRatio   : 0.50,   // 50% clean — more polluted
    winScore     : 150,    // lower bar since time is short
  },
};

/* ── Milestones ─────────────────────────────── */
const MILESTONES = [
  { score: 50,  icon: "🌊", text: "50 pts! A whole village has water!" },
  { score: 100, icon: "💧", text: "100 pts! You saved a community!" },
  { score: 150, icon: "🏅", text: "150 pts! Clean water champion!" },
  { score: 200, icon: "🏆", text: "200 pts! You're a water hero!" },
  { score: 300, icon: "⭐", text: "300 pts! Legendary rescuer!" },
];

/* ── Game Config (base, overridden by difficulty) */
const CONFIG = {
  startLives  : 3,
  cleanPoints : 10,
  bucketWidth : 64,
  dropWidth   : 28,
  dropHeight  : 34,
  heartFull   : "❤️",
  heartEmpty  : "🖤",
};

/* ── State ──────────────────────────────────── */
let score           = 0;
let lives           = CONFIG.startLives;
let timeLeft        = 30;
let running         = false;
let drops           = [];
let bucketX         = 0;
let rafId           = null;
let spawnTimer      = null;
let countdownTimer  = null;
let currentDiff     = "normal";
let milestonesHit   = [];
let nextMilestoneIdx = 0;
let audioCtx        = null;

/* ── Audio Context (lazy init) ──────────────── */
function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

function playTone(frequency, type, duration, gainVal) {
  try {
    const ctx = getAudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    gain.gain.setValueAtTime(gainVal || 0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + duration);
  } catch(e) { /* Audio not supported — fail silently */ }
}

/* Sound effects */
function sfxCatchClean() {
  // Happy ascending chime
  playTone(523, "sine", 0.12, 0.3);
  setTimeout(() => playTone(659, "sine", 0.12, 0.25), 60);
  setTimeout(() => playTone(784, "sine", 0.15, 0.2), 120);
}

function sfxCatchPolluted() {
  // Low buzzing hit
  playTone(150, "sawtooth", 0.2, 0.35);
  setTimeout(() => playTone(120, "sawtooth", 0.15, 0.2), 80);
}

function sfxMilestone() {
  // Fanfare-like arpeggio
  const notes = [523, 659, 784, 1047];
  notes.forEach((f, i) => setTimeout(() => playTone(f, "sine", 0.18, 0.3), i * 80));
}

function sfxGameOver() {
  // Descending sad tones
  playTone(400, "sine", 0.3, 0.3);
  setTimeout(() => playTone(320, "sine", 0.3, 0.25), 200);
  setTimeout(() => playTone(260, "sine", 0.4, 0.2), 400);
}

function sfxWin() {
  // Victory ascending
  const notes = [523, 659, 784, 1047, 1319];
  notes.forEach((f, i) => setTimeout(() => playTone(f, "sine", 0.2, 0.3), i * 100));
}

/* ── Difficulty Button Wiring ───────────────── */
const diffBtns = document.querySelectorAll(".diff-btn");
diffBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    diffBtns.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentDiff = btn.dataset.diff;
  });
});

/* ── Screen Manager ─────────────────────────── */
function showScreen(name) {
  Object.entries(screens).forEach(([key, el]) => {
    el.classList.toggle("active", key === name);
  });
}

/* ── Start Flow ─────────────────────────────── */
btnStart.addEventListener("click", startGame);
btnAgain.addEventListener("click", () => { showScreen("start"); });

function startGame() {
  const diff = DIFFICULTIES[currentDiff];

  score          = 0;
  lives          = CONFIG.startLives;
  timeLeft       = diff.gameDuration;
  drops          = [];
  running        = true;
  milestonesHit  = [];
  nextMilestoneIdx = 0;

  updateHUD();
  clearDrops();
  hudDiff.textContent = diff.label;
  showScreen("game");

  bucketX = window.innerWidth / 2;
  placeBucket(bucketX);

  spawnTimer     = setInterval(spawnDrop, diff.spawnInterval);
  countdownTimer = setInterval(tickTimer, 1000);
  rafId          = requestAnimationFrame(gameLoop);
}

/* ── Timer ──────────────────────────────────── */
function tickTimer() {
  if (!running) return;
  timeLeft--;
  timerEl.textContent = timeLeft;

  if (timeLeft <= 10) {
    timerEl.classList.remove("flash");
    void timerEl.offsetWidth;
    timerEl.classList.add("flash");
  }

  if (timeLeft <= 0) endGame();
}

/* ── Input: Mouse ───────────────────────────── */
document.addEventListener("mousemove", (e) => {
  if (!running) return;
  bucketX = clamp(e.clientX, 30, window.innerWidth - 30);
});

/* ── Input: Touch ───────────────────────────── */
document.addEventListener("touchmove", (e) => {
  if (!running) return;
  e.preventDefault();
  bucketX = clamp(e.touches[0].clientX, 30, window.innerWidth - 30);
}, { passive: false });

function placeBucket(x) {
  bucket.style.left = x + "px";
}

/* ── Spawn Drops ────────────────────────────── */
function spawnDrop() {
  if (!running) return;
  const diff    = DIFFICULTIES[currentDiff];
  const isClean = Math.random() < diff.cleanRatio;
  const el      = document.createElement("div");
  el.classList.add("drop", isClean ? "clean" : "polluted");

  const areaW = gameArea.clientWidth;
  const xPos  = randomBetween(20, areaW - 20);
  const speed = randomBetween(diff.dropSpeedMin, diff.dropSpeedMax);

  el.style.left = xPos + "px";
  el.style.top  = "-60px";
  gameArea.appendChild(el);
  drops.push({ el, x: xPos, y: -60, speed, isClean });
}

/* ── Game Loop ──────────────────────────────── */
function gameLoop() {
  if (!running) return;

  placeBucket(bucketX);

  const areaH   = gameArea.clientHeight;
  const bucketY = areaH - 60;
  const halfBW  = CONFIG.bucketWidth / 2;

  drops = drops.filter((drop) => {
    drop.y += drop.speed;
    drop.el.style.top = drop.y + "px";

    const dLeft   = drop.x - CONFIG.dropWidth / 2;
    const dRight  = drop.x + CONFIG.dropWidth / 2;
    const dBottom = drop.y + CONFIG.dropHeight;
    const bLeft   = bucketX - halfBW;
    const bRight  = bucketX + halfBW;

    const horizontalHit = dRight > bLeft && dLeft < bRight;
    const verticalHit   = dBottom >= bucketY && drop.y < bucketY + 50;

    if (horizontalHit && verticalHit) {
      catchDrop(drop);
      return false;
    }

    if (drop.y > areaH + 20) {
      drop.el.remove();
      return false;
    }

    return true;
  });

  rafId = requestAnimationFrame(gameLoop);
}

/* ── Catch / Hit ────────────────────────────── */
function catchDrop(drop) {
  createSplash(drop.x, drop.y + drop.el.offsetHeight / 2, drop.isClean ? "clean" : "polluted");

  if (drop.isClean) {
    score += CONFIG.cleanPoints;
    scoreEl.textContent = score;
    showScorePop(drop.x, drop.y, `+${CONFIG.cleanPoints}`, "good");
    sfxCatchClean();
    checkMilestones();
  } else {
    lives = Math.max(0, lives - 1);
    updateHearts();
    showScorePop(drop.x, drop.y, "-1 ❤️", "bad");
    flashElement(livesEl);
    sfxCatchPolluted();

    if (lives <= 0) {
      setTimeout(endGame, 200);
    }
  }

  drop.el.remove();
}

/* ── Milestone Tracking ─────────────────────── */
function checkMilestones() {
  if (nextMilestoneIdx >= MILESTONES.length) return;
  const m = MILESTONES[nextMilestoneIdx];
  if (score >= m.score) {
    milestonesHit.push(m);
    nextMilestoneIdx++;
    showMilestone(m);
    sfxMilestone();
  }
}

function showMilestone(m) {
  milestoneIcon.textContent = m.icon;
  milestoneText.textContent = m.text;
  milestoneOverlay.classList.remove("hidden");
  milestoneOverlay.classList.add("pop");
  setTimeout(() => {
    milestoneOverlay.classList.add("hidden");
    milestoneOverlay.classList.remove("pop");
  }, 2000);
}

/* ── HUD helpers ────────────────────────────── */
function updateHUD() {
  scoreEl.textContent = score;
  timerEl.textContent = timeLeft;
  updateHearts();
}

function updateHearts() {
  let h = "";
  for (let i = 0; i < CONFIG.startLives; i++) {
    h += i < lives ? CONFIG.heartFull : CONFIG.heartEmpty;
  }
  livesEl.textContent = h;
}

function flashElement(el) {
  el.classList.remove("flash");
  void el.offsetWidth;
  el.classList.add("flash");
}

/* ── Visual FX ──────────────────────────────── */
function createSplash(x, y, type) {
  const s = document.createElement("div");
  s.classList.add("splash", type);
  s.style.width  = "28px";
  s.style.height = "28px";
  s.style.left   = (x - 14) + "px";
  s.style.top    = y + "px";
  gameArea.appendChild(s);
  s.addEventListener("animationend", () => s.remove());
}

function showScorePop(x, y, text, cls) {
  const p = document.createElement("div");
  p.classList.add("score-pop", cls);
  p.textContent = text;
  p.style.left  = (x - 20) + "px";
  p.style.top   = y + "px";
  gameArea.appendChild(p);
  p.addEventListener("animationend", () => p.remove());
}

/* ── End Game ───────────────────────────────── */
function endGame() {
  if (!running) return;
  running = false;

  clearInterval(spawnTimer);
  clearInterval(countdownTimer);
  cancelAnimationFrame(rafId);
  clearDrops();

  const diff = DIFFICULTIES[currentDiff];
  let icon, title, msg;

  if (lives <= 0) {
    icon  = "💀";
    title = "Game Over!";
    msg   = "You ran out of lives. Polluted water wins this round.";
    sfxGameOver();
  } else if (score >= diff.winScore) {
    icon  = "🏆";
    title = "Amazing!";
    msg   = "You're a water rescue champion! The world needs you.";
    sfxWin();
  } else if (score >= diff.winScore / 2) {
    icon  = "💧";
    title = "Well Done!";
    msg   = "Great effort! Every clean drop you saved matters.";
  } else {
    icon  = "🌊";
    title = "Time's Up!";
    msg   = "Every drop counts. Keep trying to save more!";
  }

  resultIcon.textContent  = icon;
  resultTitle.textContent = title;
  finalScore.textContent  = score;
  resultMsg.textContent   = msg;

  // Render milestones reached on end screen
  milestonesReached.innerHTML = "";
  if (milestonesHit.length > 0) {
    const label = document.createElement("p");
    label.className = "milestones-label";
    label.textContent = "Milestones Reached:";
    milestonesReached.appendChild(label);
    milestonesHit.forEach(m => {
      const tag = document.createElement("span");
      tag.className = "milestone-tag";
      tag.textContent = `${m.icon} ${m.text.split("!")[0]}!`;
      milestonesReached.appendChild(tag);
    });
  }

  showScreen("end");
}

/* ── Cleanup helpers ────────────────────────── */
function clearDrops() {
  drops.forEach(d => d.el.remove());
  drops = [];
  gameArea.querySelectorAll(".splash, .score-pop").forEach(e => e.remove());
}

/* ── Utilities ──────────────────────────────── */
function randomBetween(min, max) {
  return Math.random() * (max - min) + min;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/* ── Init ───────────────────────────────────── */
showScreen("start");