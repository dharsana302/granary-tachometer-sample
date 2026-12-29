(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlaySubtitle = document.getElementById("overlay-subtitle");
  const btnStart = document.getElementById("btn-start");
  const btnMute = document.getElementById("btn-mute");
  const btnRestart = document.getElementById("btn-restart");
  const hudStage = document.getElementById("hud-stage");
  const hudChutes = document.getElementById("hud-chutes");
  const hudRpm = document.getElementById("hud-rpm");
  const hudCells = document.getElementById("hud-cells");
  const hudMove = document.getElementById("hud-move");
  const hudTime = document.getElementById("hud-time");
  let moveBudgetMax = 4500;
  let moveBudget = 4500;

  const W = canvas.width;
  const H = canvas.height;

  // --- Audio (Web Audio API synth) ---
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freq, endFreq, dur, type = "triangle", vol = 0.08) {
    if (muted || !audioCtx) return;
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    }
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + dur);
  }

  const sfx = {
    jump: () => playTone(260, 520, 0.11, "triangle", 0.08),
    wallJump: () => playTone(320, 660, 0.12, "triangle", 0.08),
    dash: () => playTone(520, 140, 0.16, "sawtooth", 0.07),
    pickup: () => {
      playTone(660, 880, 0.09, "sine", 0.09);
      setTimeout(() => playTone(990, 1320, 0.11, "sine", 0.06), 45);
    },
    spring: () => playTone(220, 880, 0.2, "sawtooth", 0.07),
    hurt: () => playTone(190, 65, 0.26, "sawtooth", 0.11),
    checkpoint: () => {
      playTone(523, 523, 0.1, "triangle", 0.07);
      setTimeout(() => playTone(659, 659, 0.12, "triangle", 0.07), 70);
    },
    machine: () => {
      playTone(180, 120, 0.08, "square", 0.07);
      setTimeout(() => playTone(300, 680, 0.22, "sawtooth", 0.06), 60);
    },
    align: () => {
      [587, 784, 1175].forEach((f, i) =>
        setTimeout(() => playTone(f, f * 1.02, 0.14, "sine", 0.09), i * 55)
      );
    },
    clear: () => {
      [523, 659, 784, 1046].forEach((f, i) =>
        setTimeout(() => playTone(f, f, 0.16, "triangle", 0.08), i * 80)
      );
    },
  };

  // --- Levels ---
  // Coordinates are in world pixels (camera scrolls horizontally & slightly vertically)
  const LEVELS = [
    {
      name: "CALIBRATION BAY (TUTORIAL)",
      width: 1024,
      height: 576,
      spawn: { x: 70, y: 400 },
      goal: { x: 910, y: 314, w: 54, h: 96 },
      platforms: [
        { x: 0, y: 460, w: 1024, h: 116 },
        { x: 380, y: 380, w: 220, h: 28 },
        { x: 760, y: 410, w: 264, h: 50 },
      ],
      moving: [],
      springs: [],
      spikes: [],
      saws: [],
      augers: [],
      checkpoints: [],
      cells: [
        { x: 210, y: 420 },
        { x: 490, y: 340 },
        { x: 820, y: 370 },
      ],
      chutes: [
        { x: 300, topY: 0, bottomY: 460, rpm: 1400, speedIndex: 1, speedMult: 1.0, targetRpm: 4500, synced: false, grainPhase: 0 },
        { x: 640, topY: 0, bottomY: 460, rpm: 1400, speedIndex: 2, speedMult: 1.5, targetRpm: 6750, synced: false, grainPhase: 14 },
      ],
      signs: [
        { x: 140, y: 320, text: "1. MOVE & JUMP (A/D + SPACE)" },
        { x: 300, y: 175, text: "2. SYNC C1 TO 4500 RPM" },
        { x: 520, y: 265, text: "3. SET C2 SPEED [2] / SCROLL" },
        { x: 810, y: 240, text: "4. SYNC BOTH -> UNLOCK GATE" },
      ],
    },
    {
      name: "TURBO MANIFOLD",
      width: 1024,
      height: 576,
      spawn: { x: 46, y: 400 },
      goal: { x: 936, y: 130, w: 54, h: 96 },
      platforms: [
        { x: 0, y: 460, w: 320, h: 116 },
        { x: 350, y: 390, w: 260, h: 32 },
        { x: 650, y: 460, w: 374, h: 116 },
        { x: 860, y: 226, w: 164, h: 30 },
      ],
      moving: [
        { x: 670, y: 310, w: 96, h: 22, axis: "x", range: 64, speed: 2.0, phase: 0 },
      ],
      springs: [
        { x: 800, y: 444, w: 46, h: 16, power: -720 },
      ],
      spikes: [],
      saws: [],
      augers: [
        { x: 455, y: 356, w: 44, h: 34, baseX: 455, range: 76, speed: 2.3 },
        { x: 710, y: 426, w: 44, h: 34, baseX: 710, range: 68, speed: 2.7 },
        { x: 880, y: 192, w: 44, h: 34, baseX: 890, range: 36, speed: 2.1 },
      ],
      checkpoints: [
        { x: 365, y: 340, active: false },
      ],
      cells: [
        { x: 180, y: 420 },
        { x: 480, y: 310 },
        { x: 760, y: 260 },
        { x: 920, y: 390 },
      ],
      chutes: [
        { x: 220, topY: 0, bottomY: 460, rpm: 1400, speedIndex: 0, speedMult: 0.5, targetRpm: 2250, synced: false, grainPhase: 0 },
        { x: 540, topY: 0, bottomY: 390, rpm: 1400, speedIndex: 1, speedMult: 1.0, targetRpm: 4500, synced: false, grainPhase: 10 },
        { x: 890, topY: 0, bottomY: 460, rpm: 1400, speedIndex: 2, speedMult: 1.5, targetRpm: 6750, synced: false, grainPhase: 20 },
      ],
    },
    {
      name: "INTAKE MANIFOLD",
      width: 2450,
      height: 680,
      spawn: { x: 80, y: 470 },
      goal: { x: 2300, y: 220, w: 54, h: 96 },
      platforms: [
        { x: 0, y: 540, w: 460, h: 140 },
        { x: 540, y: 490, w: 220, h: 36 },
        { x: 830, y: 430, w: 210, h: 36 },
        { x: 1110, y: 490, w: 240, h: 190 },
        { x: 1410, y: 400, w: 180, h: 34 },
        // Wall-jump shaft
        { x: 1650, y: 250, w: 38, h: 290 },
        { x: 1810, y: 170, w: 38, h: 330 },
        { x: 1650, y: 540, w: 260, h: 140 },
        // Upper run to goal
        { x: 1930, y: 316, w: 220, h: 36 },
        { x: 2220, y: 316, w: 230, h: 364 },
      ],
      moving: [
        { x: 1090, y: 310, w: 110, h: 24, axis: "x", range: 110, speed: 1.5, phase: 0 },
      ],
      springs: [
        { x: 1290, y: 474, w: 46, h: 16, power: -760 },
      ],
      spikes: [
        { x: 1150, y: 474, w: 64, h: 16 },
        { x: 2010, y: 300, w: 60, h: 16 },
      ],
      saws: [
        { x: 935, y: 350, r: 22, axis: "y", range: 60, speed: 2.0, phase: 0 },
      ],
      checkpoints: [
        { x: 1125, y: 440, active: false },
      ],
      cells: [
        { x: 320, y: 490 },
        { x: 640, y: 440 },
        { x: 935, y: 380 },
        { x: 1210, y: 260 },
        { x: 1495, y: 350 },
        { x: 1748, y: 390 },
        { x: 1748, y: 270 },
        { x: 2040, y: 230 },
      ],
    },
    {
      name: "CAMSHAFT FOUNDRY",
      width: 2800,
      height: 700,
      spawn: { x: 80, y: 500 },
      goal: { x: 2650, y: 210, w: 54, h: 96 },
      platforms: [
        { x: 0, y: 560, w: 320, h: 140 },
        { x: 400, y: 520, w: 170, h: 32 },
        { x: 640, y: 450, w: 140, h: 32 },
        { x: 860, y: 540, w: 280, h: 160 },
        // Piston alley
        { x: 1220, y: 490, w: 180, h: 32 },
        { x: 1500, y: 430, w: 160, h: 32 },
        { x: 1740, y: 540, w: 220, h: 160 },
        // Twin towers
        { x: 2030, y: 290, w: 40, h: 320 },
        { x: 2210, y: 220, w: 40, h: 330 },
        { x: 2340, y: 350, w: 180, h: 32 },
        { x: 2580, y: 306, w: 220, h: 394 },
      ],
      moving: [
        { x: 640, y: 300, w: 120, h: 24, axis: "x", range: 130, speed: 1.9, phase: 0.4 },
        { x: 1450, y: 290, w: 110, h: 24, axis: "y", range: 90, speed: 1.7, phase: 1.2 },
      ],
      springs: [
        { x: 960, y: 524, w: 48, h: 16, power: -790 },
        { x: 1820, y: 524, w: 48, h: 16, power: -820 },
      ],
      spikes: [
        { x: 450, y: 504, w: 48, h: 16 },
        { x: 1030, y: 524, w: 64, h: 16 },
        { x: 1270, y: 474, w: 56, h: 16 },
        { x: 2400, y: 334, w: 64, h: 16 },
      ],
      saws: [
        { x: 720, y: 390, r: 22, axis: "y", range: 85, speed: 2.3, phase: 0 },
        { x: 1580, y: 360, r: 24, axis: "x", range: 85, speed: 2.1, phase: 0.8 },
        { x: 2140, y: 370, r: 22, axis: "y", range: 100, speed: 2.4, phase: 1.5 },
      ],
      checkpoints: [
        { x: 890, y: 490, active: false },
        { x: 1765, y: 490, active: false },
      ],
      cells: [
        { x: 260, y: 500 },
        { x: 485, y: 430 },
        { x: 710, y: 395 },
        { x: 700, y: 245 },
        { x: 1310, y: 410 },
        { x: 1580, y: 375 },
        { x: 1844, y: 340 },
        { x: 2140, y: 440 },
        { x: 2140, y: 260 },
        { x: 2430, y: 260 },
      ],
    },
    {
      name: "REDLINE TURBINE",
      width: 3000,
      height: 700,
      spawn: { x: 80, y: 490 },
      goal: { x: 2840, y: 180, w: 54, h: 96 },
      platforms: [
        { x: 0, y: 550, w: 280, h: 150 },
        { x: 370, y: 490, w: 130, h: 28 },
        { x: 580, y: 430, w: 130, h: 28 },
        { x: 790, y: 370, w: 130, h: 28 },
        { x: 1000, y: 520, w: 250, h: 180 },
        // Mid sprint
        { x: 1330, y: 450, w: 140, h: 28 },
        { x: 1560, y: 390, w: 140, h: 28 },
        { x: 1790, y: 450, w: 160, h: 28 },
        { x: 2040, y: 520, w: 220, h: 180 },
        // Final ascent
        { x: 2330, y: 270, w: 38, h: 290 },
        { x: 2500, y: 200, w: 38, h: 320 },
        { x: 2620, y: 330, w: 110, h: 28 },
        { x: 2770, y: 276, w: 230, h: 424 },
      ],
      moving: [
        { x: 1060, y: 300, w: 120, h: 22, axis: "x", range: 110, speed: 2.2, phase: 0 },
        { x: 1920, y: 310, w: 100, h: 22, axis: "y", range: 95, speed: 2.0, phase: 0.9 },
      ],
      springs: [
        { x: 1160, y: 504, w: 48, h: 16, power: -830 },
        { x: 2150, y: 504, w: 48, h: 16, power: -840 },
      ],
      spikes: [
        { x: 410, y: 474, w: 42, h: 16 },
        { x: 830, y: 354, w: 42, h: 16 },
        { x: 1070, y: 504, w: 64, h: 16 },
        { x: 1600, y: 374, w: 52, h: 16 },
        { x: 2080, y: 504, w: 52, h: 16 },
      ],
      saws: [
        { x: 645, y: 360, r: 22, axis: "y", range: 70, speed: 2.5, phase: 0.2 },
        { x: 1400, y: 380, r: 24, axis: "x", range: 95, speed: 2.4, phase: 1.0 },
        { x: 1870, y: 370, r: 22, axis: "y", range: 85, speed: 2.6, phase: 0.5 },
        { x: 2435, y: 360, r: 22, axis: "y", range: 110, speed: 2.7, phase: 1.4 },
      ],
      checkpoints: [
        { x: 1020, y: 470, active: false },
        { x: 2060, y: 470, active: false },
      ],
      cells: [
        { x: 220, y: 495 },
        { x: 435, y: 415 },
        { x: 645, y: 370 },
        { x: 855, y: 290 },
        { x: 1120, y: 250 },
        { x: 1400, y: 390 },
        { x: 1630, y: 315 },
        { x: 1870, y: 385 },
        { x: 2174, y: 340 },
        { x: 2435, y: 420 },
        { x: 2435, y: 240 },
        { x: 2675, y: 270 },
      ],
    },
  ];

  // --- Game State ---
  let mode = "title"; // title | playing | cleared | victory
  let stageIndex = 0;
  let level = null;
  let spawnPoint = { x: 80, y: 470 };
  let totalTime = 0;
  let stageTime = 0;
  let worldTime = 0;
  let shake = 0;
  let collected = 0;
  let rpm = 1200; // 0 .. 9000
  let rpmTarget = 1200;

  const cam = { x: 0, y: 0 };
  const particles = [];

  const player = {
    x: 80,
    y: 470,
    w: 28,
    h: 38,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: false,
    wallDir: 0, // -1 left wall, 1 right wall
    coyote: 0,
    jumpBuffer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    invuln: 0,
    runCycle: 0,
    deadTimer: 0,
  };

  // --- Input ---
  const keys = new Set();
  const jumpKeys = new Set(["Space", "ArrowUp", "KeyW"]);
  const dashKeys = new Set(["ShiftLeft", "ShiftRight", "KeyX", "KeyK"]);

  window.addEventListener("keydown", (e) => {
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
      e.preventDefault();
    }
    ensureAudio();

    if (!keys.has(e.code)) {
      if (jumpKeys.has(e.code)) player.jumpBuffer = 0.13;
      if (dashKeys.has(e.code) && mode === "playing") tryDash();
      if (e.code === "KeyE" && mode === "playing") tryInteract();
      if (e.code === "Digit1" && mode === "playing") adjustChuteSpeed(0, e.shiftKey ? -1 : 1);
      if (e.code === "Digit2" && mode === "playing") adjustChuteSpeed(1, e.shiftKey ? -1 : 1);
      if (e.code === "Digit3" && mode === "playing") adjustChuteSpeed(2, e.shiftKey ? -1 : 1);
      if (e.code === "KeyR" && mode !== "title") {
        mode = "playing";
        hideOverlay();
        restartStage();
      }
      if (e.code === "KeyM") toggleMute();
      if (e.code === "Enter" && mode !== "playing") startOrContinue();
    }
    keys.add(e.code);
  });

  window.addEventListener("keyup", (e) => keys.delete(e.code));

  document.querySelectorAll(".touch-btn").forEach((btn) => {
    const code = btn.dataset.key;
    btn.addEventListener("touchstart", (e) => {
      e.preventDefault();
      ensureAudio();
      keys.add(code);
      if (jumpKeys.has(code)) player.jumpBuffer = 0.13;
      if (dashKeys.has(code) && mode === "playing") tryDash();
    });
    btn.addEventListener("touchend", (e) => {
      e.preventDefault();
      keys.delete(code);
    });
  });

  btnStart.addEventListener("click", () => {
    ensureAudio();
    startOrContinue();
  });
  btnMute.addEventListener("click", toggleMute);
  btnRestart.addEventListener("click", () => {
    ensureAudio();
    if (mode !== "title") {
      mode = "playing";
      hideOverlay();
      restartStage();
    }
  });

  function toggleMute() {
    muted = !muted;
    btnMute.textContent = muted ? "SFX: OFF" : "SFX: ON";
  }

  function cloneLevel(idx) {
    const src = LEVELS[idx];
    return {
      ...src,
      spawn: { ...src.spawn },
      goal: { ...src.goal },
      platforms: src.platforms.map((p) => ({ ...p })),
      moving: src.moving.map((m) => ({
        ...m,
        baseX: m.x,
        baseY: m.y,
        dx: 0,
        dy: 0,
      })),
      springs: src.springs.map((s) => ({ ...s, bounce: 0 })),
      spikes: src.spikes.map((s) => ({ ...s })),
      saws: src.saws.map((s) => ({ ...s, baseX: s.x, baseY: s.y, angle: 0 })),
      checkpoints: src.checkpoints.map((c) => ({ ...c, active: false })),
      cells: src.cells.map((c) => ({ ...c, taken: false })),
      machines: (src.machines || src.platforms
        .filter((p) => p.w >= 180)
        .slice(0, 3)
        .map((p, i) => ({
          x: p.x + Math.min(p.w - 60, i === 0 ? 180 : Math.floor(p.w * 0.5)),
          y: p.y - 46,
          w: 36,
          h: 46,
          kind: i % 2 === 0 ? "valve" : "lever",
          label: i % 2 === 0 ? "GRAIN VALVE" : "TURBO LEVER",
          active: false,
          spin: 0,
        }))),
      chutes: (src.chutes || src.platforms
        .filter((p) => p.w >= 180)
        .slice(0, 3)
        .map((p, i) => ({
          x: p.x + Math.floor(p.w * (i === 0 ? 0.62 : 0.32)),
          topY: 0,
          bottomY: p.y,
          rpm: 1400,
          speedIndex: 1,
          speedMult: 1.0,
          targetRpm: 4500,
          synced: false,
          grainPhase: i * 11,
        }))),
      augers: (src.augers || src.platforms
        .filter((p) => p.w >= 190)
        .slice(1, 3)
        .map((p) => ({
          x: p.x + Math.floor(p.w * 0.72),
          y: p.y - 34,
          w: 44,
          h: 34,
        }))),
    };
  }

  function loadStage(idx) {
    stageIndex = idx;
    level = cloneLevel(idx);
    spawnPoint = { ...level.spawn };
    collected = 0;
    stageTime = 0;
    moveBudgetMax = level.moveBudget || Math.round((level.width || 2400) * 1.35);
    moveBudget = moveBudgetMax;
    particles.length = 0;
    respawnPlayer();
    updateHud();
  }

  function restartStage() {
    loadStage(stageIndex);
  }

  function respawnPlayer() {
    player.x = spawnPoint.x;
    player.y = spawnPoint.y;
    player.vx = 0;
    player.vy = 0;
    player.facing = 1;
    player.grounded = false;
    player.wallDir = 0;
    player.coyote = 0;
    player.jumpBuffer = 0;
    player.dashTimer = 0;
    player.dashCooldown = 0;
    player.invuln = 0.5;
    player.deadTimer = 0;
    rpmTarget = 1600;
  }

  function showOverlay(title, subtitle, buttonText) {
    overlayTitle.textContent = title;
    overlaySubtitle.textContent = subtitle;
    btnStart.textContent = buttonText;
    overlay.classList.add("visible");
  }

  function hideOverlay() {
    overlay.classList.remove("visible");
  }

  function startOrContinue() {
    if (mode === "title" || mode === "victory") {
      totalTime = 0;
      loadStage(0);
      mode = "playing";
      hideOverlay();
    } else if (mode === "cleared") {
      loadStage(stageIndex + 1);
      mode = "playing";
      hideOverlay();
    }
  }

  function updateHud() {
    hudStage.textContent = `${stageIndex + 1}/${LEVELS.length}`;
    if (hudChutes && level && level.chutes) {
      const synced = level.chutes.filter((c) => c.synced).length;
      hudChutes.textContent = `${synced}/${level.chutes.length}`;
      hudChutes.style.color = synced === level.chutes.length ? "#2de2e6" : "#e5b960";
    }
    if (hudRpm) {
      hudRpm.textContent = `${Math.round(rpm)}`;
      hudRpm.style.color = rpm > 7200 ? "#ff3864" : rpm > 5600 ? "#e5b960" : "#2de2e6";
    }
    hudCells.textContent = `${collected}/${level ? level.cells.length : 0}`;
    if (hudMove) {
      const pct = Math.max(0, Math.round((moveBudget / Math.max(1, moveBudgetMax)) * 100));
      hudMove.textContent = `${pct}%`;
      hudMove.style.color = pct <= 20 ? "#ff3864" : pct <= 45 ? "#e5b960" : "#eef2f7";
    }
    hudTime.textContent = (mode === "playing" ? stageTime : totalTime).toFixed(1).padStart(4, "0");
  }

  function spawnParticles(x, y, count, color, speed = 180, life = 0.45, size = 3.5) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.25 + Math.random() * 0.75) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        color,
        life,
        maxLife: life,
        size: size * (0.6 + Math.random() * 0.8),
      });
    }
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function circleRectOverlap(cx, cy, r, rect) {
    const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - nx;
    const dy = cy - ny;
    return dx * dx + dy * dy < r * r;
  }

  const SPEED_STEPS = [0.5, 1.0, 1.5, 2.0];

  function adjustChuteSpeed(index, delta = 1) {
    if (!level || !level.chutes || !level.chutes[index]) return;
    const ch = level.chutes[index];
    const len = SPEED_STEPS.length;
    ch.speedIndex = ((ch.speedIndex ?? 1) + delta + len) % len;
    ch.speedMult = SPEED_STEPS[ch.speedIndex];
    ch.targetRpm = Math.round(4500 * ch.speedMult);
    if (ch.rpm > ch.targetRpm) ch.rpm = ch.targetRpm;
    ch.synced = ch.rpm >= ch.targetRpm;
    playTone(300 + ch.speedIndex * 110, 420 + ch.speedIndex * 120, 0.08, "triangle", 0.06);
  }

  function cycleChuteSpeed(index) {
    adjustChuteSpeed(index, 1);
  }

  canvas.addEventListener("wheel", (e) => {
    if (mode !== "playing" || !level || !level.chutes) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const my = ((e.clientY - rect.top) / rect.height) * H;
    for (let i = 0; i < level.chutes.length; i++) {
      const cx = 192 + i * 94;
      const cy = H - 56;
      if (Math.hypot(mx - cx, my - cy) <= 38) {
        e.preventDefault();
        ensureAudio();
        adjustChuteSpeed(i, e.deltaY < 0 ? 1 : -1);
        return;
      }
    }
  }, { passive: false });

  canvas.addEventListener("click", (e) => {
    if (mode !== "playing" || !level || !level.chutes) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * W;
    const my = ((e.clientY - rect.top) / rect.height) * H;
    level.chutes.forEach((ch, i) => {
      const cx = 192 + i * 94;
      const cy = H - 56;
      if (Math.hypot(mx - cx, my - cy) <= 38) {
        ensureAudio();
        cycleChuteSpeed(i);
      }
    });
  });

  const popups = [];

  function refundMovementForMatch(ch) {
    if (ch.refunded) return;
    ch.refunded = true;
    const refund = Math.round(moveBudgetMax * 0.25);
    moveBudget = Math.min(moveBudgetMax, moveBudget + refund);
    ch.flash = 1;
    sfx.align();
    spawnParticles(ch.x, ch.bottomY - 56, 20, "#2de2e6", 240, 0.55, 4);
    popups.push({
      x: ch.x,
      y: ch.bottomY - 72,
      text: "ALIGNED! +25% MOVE",
      color: "#2de2e6",
      life: 1.25,
      maxLife: 1.25,
    });
  }

  function tryInteract() {
    if (!level) return;
    const px = player.x + player.w / 2;
    const py = player.y + player.h / 2;

    // 1. Silo-chute tachometer mechanisms (latch & sync)
    if (level.chutes) {
      for (const ch of level.chutes) {
        if (Math.abs(px - ch.x) < 46 && py >= ch.topY && py <= ch.bottomY + 12) {
          if (!ch.synced) {
            const exact = Math.abs(ch.rpm - ch.targetRpm) <= 180;
            ch.synced = true;
            ch.rpm = ch.targetRpm;
            shake = 7;
            rpmTarget = Math.min(9000, rpmTarget + 2600);
            player.dashCooldown = 0;
            sfx.machine();
            spawnParticles(ch.x, ch.bottomY - 24, 22, "#2de2e6", 240, 0.55, 4);
            if (exact) refundMovementForMatch(ch);
            return;
          }
        }
      }
    }

    // 2. Floor valves & turbo levers
    if (!level.machines) return;
    for (const m of level.machines) {
      const mx = m.x + m.w / 2;
      const my = m.y + m.h / 2;
      if (Math.hypot(px - mx, py - my) < 58) {
        m.active = !m.active;
        m.spin = 1;
        shake = 6;
        rpmTarget = Math.min(9000, rpmTarget + 2200);
        player.dashCooldown = 0; // Operating machinery instantly recharges boost
        sfx.machine();
        spawnParticles(
          mx,
          my - 8,
          16,
          m.active ? "#2de2e6" : "#e5b960",
          210,
          0.45,
          3.5
        );
        return;
      }
    }
  }

  function tryDash() {
    if (player.dashCooldown > 0 || player.dashTimer > 0) return;
    player.dashTimer = 0.16;
    player.dashCooldown = 0.65;
    player.vx = player.facing * 720;
    player.vy = -40;
    rpmTarget = Math.min(9000, rpmTarget + 2400);
    shake = 7;
    sfx.dash();
    spawnParticles(
      player.x + player.w / 2,
      player.y + player.h / 2,
      14,
      "#2de2e6",
      240,
      0.35,
      4
    );
  }

  function hurtPlayer() {
    if (player.invuln > 0) return;
    shake = 10;
    sfx.hurt();
    spawnParticles(
      player.x + player.w / 2,
      player.y + player.h / 2,
      20,
      "#ff3864",
      260,
      0.55,
      4.5
    );
    respawnPlayer();
  }

  // --- Update ---
  function update(dt) {
    worldTime += dt;
    if (shake > 0) shake = Math.max(0, shake - dt * 28);

    // Update particles even on overlay
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.vy += 480 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    if (mode !== "playing" || !level) return;

    stageTime += dt;
    totalTime += dt;

    // Update moving platforms
    for (const m of level.moving) {
      const prevX = m.x;
      const prevY = m.y;
      const offset = Math.sin(worldTime * m.speed + m.phase) * m.range;
      if (m.axis === "x") m.x = m.baseX + offset;
      else m.y = m.baseY + offset;
      m.dx = m.x - prevX;
      m.dy = m.y - prevY;
    }

    // Update saws
    for (const s of level.saws) {
      const offset = Math.sin(worldTime * s.speed + s.phase) * s.range;
      if (s.axis === "x") s.x = s.baseX + offset;
      else s.y = s.baseY + offset;
      s.angle += dt * 7.5;
    }

    // Update springs
    for (const sp of level.springs) {
      if (sp.bounce > 0) sp.bounce = Math.max(0, sp.bounce - dt * 4);
    }

    const allSolids = [...level.platforms, ...level.moving];

    // Timers
    if (player.coyote > 0) player.coyote -= dt;
    if (player.jumpBuffer > 0) player.jumpBuffer -= dt;
    if (player.dashCooldown > 0) player.dashCooldown -= dt;
    if (player.invuln > 0) player.invuln -= dt;

    const moveLeft = keys.has("ArrowLeft") || keys.has("KeyA");
    const moveRight = keys.has("ArrowRight") || keys.has("KeyD");
    const jumpHeld = keys.has("Space") || keys.has("ArrowUp") || keys.has("KeyW");
    const inputX = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);

    if (inputX !== 0 && player.dashTimer <= 0) {
      player.facing = inputX;
    }

    // Horizontal velocity
    const maxSpeed = 335;
    const accel = player.grounded ? 2600 : 1800;
    const friction = player.grounded ? 2200 : 500;

    if (player.dashTimer > 0) {
      player.dashTimer -= dt;
      if (Math.random() < 0.7) {
        spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 1, "#2de2e6", 70, 0.22, 3);
      }
    } else {
      if (inputX !== 0) {
        player.vx += inputX * accel * dt;
        player.vx = Math.max(-maxSpeed, Math.min(maxSpeed, player.vx));
      } else {
        if (Math.abs(player.vx) <= friction * dt) player.vx = 0;
        else player.vx -= Math.sign(player.vx) * friction * dt;
      }
    }

    // Gravity & wall-slide
    const gravity = 1650;
    if (player.dashTimer <= 0) {
      player.vy += gravity * dt;
      if (player.wallDir !== 0 && !player.grounded && player.vy > 155) {
        player.vy = 155;
        if (Math.random() < 0.25) {
          spawnParticles(
            player.wallDir > 0 ? player.x + player.w : player.x,
            player.y + player.h * 0.6,
            1,
            "#e5b960",
            55,
            0.25,
            2.5
          );
        }
      }
      if (player.vy > 900) player.vy = 900;
    }

    // Jump / Wall-jump
    if (player.jumpBuffer > 0) {
      if (player.coyote > 0) {
        player.vy = -610;
        player.grounded = false;
        player.coyote = 0;
        player.jumpBuffer = 0;
        sfx.jump();
        spawnParticles(player.x + player.w / 2, player.y + player.h, 6, "#e5b960", 110, 0.28, 3);
      } else if (player.wallDir !== 0) {
        player.vy = -590;
        player.vx = -player.wallDir * 390;
        player.facing = -player.wallDir;
        player.wallDir = 0;
        player.jumpBuffer = 0;
        sfx.wallJump();
        spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 8, "#2de2e6", 140, 0.3, 3);
      }
    }

    // Variable jump height
    if (!jumpHeld && player.vy < -230 && player.dashTimer <= 0) {
      player.vy *= 0.86;
    }

    // Move X & resolve
    player.x += player.vx * dt;
    player.wallDir = 0;
    if (player.x < 0) {
      player.x = 0;
      player.vx = 0;
    }
    if (player.x + player.w > level.width) {
      player.x = level.width - player.w;
      player.vx = 0;
    }
    for (const s of allSolids) {
      if (rectsOverlap(player, s)) {
        if (player.vx > 0) {
          player.x = s.x - player.w;
          player.vx = 0;
          player.wallDir = 1;
        } else if (player.vx < 0) {
          player.x = s.x + s.w;
          player.vx = 0;
          player.wallDir = -1;
        }
      }
    }

    // Move Y & resolve
    player.y += player.vy * dt;
    const wasGrounded = player.grounded;
    player.grounded = false;
    let standingOn = null;
    for (const s of allSolids) {
      if (rectsOverlap(player, s)) {
        if (player.vy > 0) {
          player.y = s.y - player.h;
          player.vy = 0;
          player.grounded = true;
          standingOn = s;
        } else if (player.vy < 0) {
          player.y = s.y + s.h;
          player.vy = 0;
        }
      }
    }

    if (standingOn && standingOn.dx !== undefined) {
      player.x += standingOn.dx;
      player.y += standingOn.dy;
    }

    if (player.grounded) {
      player.coyote = 0.11;
      if (!wasGrounded) {
        spawnParticles(player.x + player.w / 2, player.y + player.h, 5, "#9ab0cc", 85, 0.25, 2.5);
      }
    }

    // Springs
    for (const sp of level.springs) {
      if (rectsOverlap(player, sp) && player.vy >= -40) {
        player.vy = sp.power;
        player.grounded = false;
        player.coyote = 0;
        sp.bounce = 1;
        shake = 5;
        rpmTarget = Math.min(9000, rpmTarget + 1800);
        sfx.spring();
        spawnParticles(sp.x + sp.w / 2, sp.y, 12, "#e5b960", 220, 0.4, 3.5);
      }
    }

    // Checkpoints
    for (const cp of level.checkpoints) {
      if (!cp.active && rectsOverlap(player, { x: cp.x - 16, y: cp.y, w: 32, h: 50 })) {
        cp.active = true;
        spawnPoint = { x: cp.x - player.w / 2, y: cp.y + 8 };
        sfx.checkpoint();
        spawnParticles(cp.x, cp.y + 18, 12, "#2de2e6", 160, 0.45, 3.5);
      }
    }

    // Cells
    for (const c of level.cells) {
      if (!c.taken) {
        const dx = player.x + player.w / 2 - c.x;
        const dy = player.y + player.h / 2 - c.y;
        if (dx * dx + dy * dy < 28 * 28) {
          c.taken = true;
          collected++;
          rpmTarget = Math.min(9000, rpmTarget + 1200);
          sfx.pickup();
          spawnParticles(c.x, c.y, 10, "#e5b960", 160, 0.4, 3.5);
        }
      }
    }

    // Hazards
    for (const sp of level.spikes) {
      if (rectsOverlap(player, sp)) hurtPlayer();
    }
    for (const saw of level.saws) {
      if (circleRectOverlap(saw.x, saw.y, saw.r * 0.85, player)) hurtPlayer();
    }
    if (level.augers) {
      for (const ag of level.augers) {
        if (ag.range) {
          ag.x = (ag.baseX ?? ag.x) + Math.sin(worldTime * (ag.speed || 1.6)) * ag.range;
        }
        if (rectsOverlap(player, { x: ag.x + 4, y: ag.y + 4, w: ag.w - 8, h: ag.h - 4 })) {
          hurtPlayer();
        }
      }
    }
    if (player.y > level.height + 60) {
      hurtPlayer();
    }

    // Silo-chute tachometer update (stream charges chute & player RPM)
    let chutesSynced = 0;
    const totalChutes = level.chutes ? level.chutes.length : 0;
    if (level.chutes) {
      const px = player.x + player.w / 2;
      const py = player.y + player.h / 2;
      for (const ch of level.chutes) {
        ch.grainPhase += dt * (ch.synced ? 260 : 120);
        const inStream = Math.abs(px - ch.x) < 26 && py >= ch.topY && py <= ch.bottomY;
        if (!ch.synced) {
          if (inStream) {
            ch.rpm = Math.min(ch.targetRpm, ch.rpm + dt * 4200);
            rpmTarget = Math.min(9000, rpmTarget + dt * 1600);
            if (ch.rpm >= ch.targetRpm) {
              ch.synced = true;
              ch.rpm = ch.targetRpm;
              shake = 6;
              player.dashCooldown = 0;
              sfx.machine();
              spawnParticles(ch.x, ch.bottomY - 20, 20, "#2de2e6", 220, 0.5, 4);
              refundMovementForMatch(ch);
            }
          } else {
            ch.rpm = Math.max(1400, ch.rpm - dt * 650);
          }
        }
        if (ch.synced) {
          chutesSynced++;
          // Over-spinning a synced chute inside its grain stream risks flywheel redline overload
          if (inStream && (ch.speedMult ?? 1) >= 1.5) {
            ch.rpm += dt * 1150 * (ch.speedMult ?? 1);
            if (ch.rpm >= 8200) {
              ch.rpm = 2000;
              ch.synced = false;
              shake = 12;
              spawnParticles(ch.x, ch.bottomY - 38, 26, "#ff3864", 260, 0.55, 4.5);
              hurtPlayer();
            }
          }
        }
        ch.wheelAngle = (ch.wheelAngle || 0) + dt * ((ch.rpm / 1200) * (ch.speedMult ?? 1));
        if (ch.flash > 0) ch.flash = Math.max(0, ch.flash - dt * 1.6);
      }
      // Mechanical shaft torque coupling between adjacent flywheels
      for (let i = 0; i < level.chutes.length - 1; i++) {
        const a = level.chutes[i];
        const b = level.chutes[i + 1];
        const diff = a.rpm - b.rpm;
        const transfer = diff * dt * 0.25;
        if (!a.synced) a.rpm = Math.max(1400, a.rpm - transfer);
        if (!b.synced) b.rpm = Math.max(1400, b.rpm + transfer);
      }
    }

    // Goal (unlocked once all silo-chute tachometers are synced)
    const gateUnlocked = totalChutes === 0 || chutesSynced >= totalChutes;
    if (gateUnlocked && rectsOverlap(player, level.goal)) {
      sfx.clear();
      spawnParticles(
        level.goal.x + level.goal.w / 2,
        level.goal.y + level.goal.h / 2,
        30,
        "#2de2e6",
        300,
        0.75,
        5
      );
      if (stageIndex + 1 < LEVELS.length) {
        mode = "cleared";
        showOverlay(
          `STAGE ${stageIndex + 1} CLEARED`,
          `${level.name} complete — ${collected}/${level.cells.length} RPM cells in ${stageTime.toFixed(1)}s.`,
          "NEXT STAGE"
        );
      } else {
        mode = "victory";
        for (let b = 0; b < 5; b++) {
          setTimeout(() => {
            spawnParticles(
              level.goal.x + (b - 2) * 40,
              level.goal.y - 20,
              24,
              b % 2 === 0 ? "#e5b960" : "#2de2e6",
              320,
              0.9,
              4.5
            );
          }, b * 120);
        }
        showOverlay(
          "REDLINE CONQUERED",
          `All ${LEVELS.length} granary floors synchronized! Total time: ${totalTime.toFixed(1)}s · Final stage cells: ${collected}/${level.cells.length}.`,
          "PLAY AGAIN"
        );
      }
    }

    // Redline limit check on main tachometer (players must never exceed 8500 RPM)
    const REDLINE_LIMIT = 8500;
    if (rpm >= REDLINE_LIMIT) {
      shake = 14;
      rpm = 2200;
      rpmTarget = 2200;
      spawnParticles(
        player.x + player.w / 2,
        player.y + player.h / 2,
        28,
        "#ff3864",
        300,
        0.6,
        4.5
      );
      hurtPlayer();
    }

    // RPM meter tracks speed + dash + pickups
    const speedRatio = Math.min(1, Math.hypot(player.vx, player.vy * 0.45) / 520);
    const baseRpm = 1200 + speedRatio * 5200;
    rpmTarget = Math.max(baseRpm, rpmTarget - dt * 1500);
    rpm += (rpmTarget - rpm) * Math.min(1, dt * 8);

    if (Math.abs(player.vx) > 20 && player.grounded) {
      player.runCycle += dt * (Math.abs(player.vx) / 28);
    }

    // Drain limited movement budget based on horizontal travel
    if (mode === "playing" && Math.abs(player.vx) > 15) {
      moveBudget = Math.max(0, moveBudget - Math.abs(player.vx) * dt);
      if (moveBudget <= 0) {
        mode = "cleared";
        stageIndex = Math.max(0, stageIndex - 1); // Next click retries same stage
        sfx.hurt();
        showOverlay(
          "MOVEMENT DEPLETED",
          `You ran out of movement budget on ${level.name}. Optimize your route and try again.`,
          "RETRY STAGE"
        );
      }
    }

    // Single-screen camera: keep camera anchored (full level is fit in render())
    cam.x = 0;
    cam.y = 0;

    updateHud();
  }

  // --- Rendering ---
  function drawGear(cx, cy, r, teeth, angle, color, holeRatio = 0.42) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    const outer = r + 10;
    const inner = r - 4;
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i * Math.PI) / teeth;
      const rad = i % 2 === 0 ? outer : inner;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();

    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(0, 0, r * holeRatio, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Ambient golden grain dust motes
  const DUST_MOTES = Array.from({ length: 55 }, (_, i) => ({
    x: (i * 197.3) % 1024,
    y: (i * 131.7) % 576,
    r: 1 + (i % 3) * 0.7,
    speed: 8 + (i % 5) * 4,
    drift: (i % 2 === 0 ? 1 : -1) * (4 + (i % 4) * 2),
    phase: i * 1.13,
  }));

  // --- Pixel-Art Environment Helpers (2px crisp pixel grid) ---
  function pxRect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x / 2) * 2, Math.round(y / 2) * 2, Math.round(w / 2) * 2, Math.round(h / 2) * 2);
  }

  function drawPixelSilo(x, y, w, h) {
    // Stepped 5-band cylindrical pixel shading
    const bands = [
      { f: 0.0, sw: 0.14, c: "#181c22" },
      { f: 0.14, sw: 0.16, c: "#262c35" },
      { f: 0.3, sw: 0.22, c: "#343b46" },
      { f: 0.52, sw: 0.24, c: "#282e37" },
      { f: 0.76, sw: 0.24, c: "#14181e" },
    ];
    for (const b of bands) {
      pxRect(x + w * b.f, y, w * b.sw + 2, h, b.c);
    }

    // Dithered concrete edge transitions
    ctx.fillStyle = "#2f3640";
    for (let dy = y + 6; dy < y + h - 8; dy += 8) {
      pxRect(x + w * 0.28, dy, 4, 4, "#343b46");
      pxRect(x + w * 0.5, dy + 4, 4, 4, "#282e37");
    }

    // Horizontal steel tension hoops + rivets
    for (let hy = y + 48; hy < y + h; hy += 58) {
      pxRect(x - 2, hy, w + 4, 6, "#14171c");
      pxRect(x - 2, hy, w + 4, 2, "#6c5d42");
      for (let rx = x + 10; rx < x + w - 8; rx += 22) {
        pxRect(rx, hy + 2, 2, 2, "#c8a45c");
      }
    }

    // Silo top cap lip
    pxRect(x - 4, y - 4, w + 8, 8, "#3e4652");
    pxRect(x - 4, y - 4, w + 8, 2, "#7f8d9f");
    pxRect(x - 4, y + 4, w + 8, 2, "#0f1217");

    // Inspection hatch door
    const hx = x + w * 0.36;
    const hy = y + 180;
    pxRect(hx, hy, 26, 40, "#12161b");
    pxRect(hx + 2, hy + 2, 22, 36, "#2c3440");
    pxRect(hx + 18, hy + 18, 4, 4, "#e5b960");
  }

  function drawPixelPipeH(x, y, w, color = "#5b4e3e", hi = "#8b775c", lo = "#2b251e") {
    pxRect(x, y, w, 14, color);
    pxRect(x, y + 2, w, 2, hi);
    pxRect(x, y + 10, w, 4, lo);
    for (let fx = x + 64; fx < x + w - 12; fx += 96) {
      pxRect(fx, y - 4, 8, 22, lo);
      pxRect(fx + 2, y - 2, 4, 18, hi);
      // Valve wheel every second flange
      if ((Math.floor(fx / 96) & 1) === 0) {
        pxRect(fx + 2, y - 14, 4, 10, "#6d7888");
        pxRect(fx - 6, y - 18, 20, 4, "#c9384f");
        pxRect(fx - 4, y - 20, 16, 2, "#ff5c77");
      }
    }
  }

  function drawPixelPipeV(x, y, h, color = "#495464", hi = "#718096", lo = "#222933") {
    pxRect(x, y, 12, h, color);
    pxRect(x + 2, y, 2, h, hi);
    pxRect(x + 8, y, 4, h, lo);
    for (let fy = y + 72; fy < y + h - 16; fy += 108) {
      pxRect(x - 4, fy, 20, 6, lo);
      pxRect(x - 2, fy + 2, 16, 2, hi);
    }
  }

  function drawPixelMachinery(x, y) {
    // Riveted motor / separator housing
    pxRect(x, y, 88, 66, "#14181f");
    pxRect(x + 2, y + 2, 84, 62, "#2f3845");
    pxRect(x + 2, y + 2, 84, 4, "#58667a");
    // Vent louvers
    for (let ly = y + 14; ly < y + 48; ly += 8) {
      pxRect(x + 12, ly, 26, 4, "#181d25");
      pxRect(x + 12, ly, 26, 2, "#465264");
    }
    // Pressure gauge with ticking needle
    pxRect(x + 52, y + 12, 24, 24, "#14181f");
    pxRect(x + 54, y + 14, 20, 20, "#d8cfbc");
    const tick = Math.floor(worldTime * 3) % 3;
    const nx = x + 64 + (tick - 1) * 4;
    pxRect(x + 62, y + 24, 4, 4, "#14181f");
    pxRect(nx, y + 18, 2, 6, "#d9304f");
    // Status lamp
    const on = Math.floor(worldTime * 2) % 2 === 0;
    pxRect(x + 54, y + 44, 8, 8, "#14181f");
    pxRect(x + 56, y + 46, 4, 4, on ? "#e5b960" : "#5a4926");
    pxRect(x + 66, y + 44, 8, 8, "#14181f");
    pxRect(x + 68, y + 46, 4, 4, "#2de2e6");
  }

  function drawBackground() {
    // Warm dusty industrial interior gradient (high clerestory dusk -> deep silo pit)
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "#1c222b");
    grad.addColorStop(0.32, "#25262a");
    grad.addColorStop(0.7, "#1a1c21");
    grad.addColorStop(1, "#101216");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Distant clerestory skylight windows & warm diagonal sunbeams
    const skyOffset = -(cam.x * 0.08) % 340;
    for (let x = skyOffset - 120; x < W + 220; x += 340) {
      pxRect(x, 0, 120, 22, "rgba(245, 206, 126, 0.22)");
      pxRect(x + 8, 4, 104, 14, "rgba(255, 224, 150, 0.35)");
      pxRect(x + 38, 0, 6, 22, "#1c222b");
      pxRect(x + 76, 0, 6, 22, "#1c222b");

      const beam = ctx.createLinearGradient(x + 60, 0, x + 230, H);
      beam.addColorStop(0, "rgba(245, 206, 126, 0.12)");
      beam.addColorStop(0.65, "rgba(229, 185, 96, 0.04)");
      beam.addColorStop(1, "rgba(229, 185, 96, 0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(x + 4, 22);
      ctx.lineTo(x + 118, 22);
      ctx.lineTo(x + 310, H);
      ctx.lineTo(x + 115, H);
      ctx.closePath();
      ctx.fill();
    }

    // Far parallax: pixel-art cylindrical concrete grain silos
    const farSiloX = -(cam.x * 0.14) % 180;
    for (let x = farSiloX - 180; x < W + 180; x += 180) {
      drawPixelSilo(x, 48, 148, H - 48);
    }

    // Horizontal overhead & mid-level industrial pipe runs
    drawPixelPipeH(-((cam.x * 0.18) % 96), 108, W + 120);
    drawPixelPipeH(-((cam.x * 0.24) % 96), 372, W + 120, "#3b4754", "#607285", "#1c2229");

    // Mid-far parallax: stepped/terraced interior silo galleries & machinery
    const tierShift = cam.x * 0.22;
    const tiers = [
      { y: 164, h: 12, col: "#2a2e34", lampStep: 280 },
      { y: 304, h: 14, col: "#23272d", lampStep: 240 },
      { y: 448, h: 16, col: "#1d2026", lampStep: 220 },
    ];
    for (let ti = 0; ti < tiers.length; ti++) {
      const t = tiers[ti];
      pxRect(0, t.y, W, t.h, t.col);
      pxRect(0, t.y, W, 2, "#596475");
      // Handrail line & posts
      pxRect(0, t.y - 14, W, 2, "rgba(142, 160, 184, 0.22)");
      const postX = -(tierShift % 44);
      for (let x = postX; x < W; x += 44) {
        pxRect(x, t.y - 14, 2, 14, "rgba(142, 160, 184, 0.18)");
      }

      // Pixel machinery units resting on middle & lower terraces
      if (ti >= 1) {
        const mStart = -(tierShift % 360) + (ti * 140);
        for (let x = mStart - 120; x < W + 120; x += 360) {
          drawPixelMachinery(x, t.y - 66);
        }
      }

      // Warm amber industrial work lamps under each terrace
      const lxStart = -(tierShift % t.lampStep);
      for (let x = lxStart; x < W + t.lampStep; x += t.lampStep) {
        const glow = ctx.createRadialGradient(x, t.y + t.h + 4, 2, x, t.y + t.h + 4, 52);
        glow.addColorStop(0, "rgba(245, 198, 102, 0.28)");
        glow.addColorStop(1, "rgba(245, 198, 102, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, t.y + t.h + 4, 52, 0, Math.PI * 2);
        ctx.fill();
        pxRect(x - 4, t.y + t.h, 8, 4, "#f2c86b");
      }
    }

    // Mid parallax: riveted steel X-braced elevator columns, vertical pipes & grain chutes
    const colStart = -(cam.x * 0.34) % 420;
    for (let x = colStart - 100; x < W + 200; x += 420) {
      drawPixelPipeV(x - 22, 0, H);

      // Steel truss column
      pxRect(x, 0, 10, H, "rgba(18, 22, 29, 0.72)");
      pxRect(x + 34, 0, 10, H, "rgba(18, 22, 29, 0.72)");
      ctx.strokeStyle = "rgba(38, 46, 58, 0.65)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let y = 0; y < H; y += 64) {
        ctx.moveTo(x + 5, y);
        ctx.lineTo(x + 39, y + 64);
        ctx.moveTo(x + 39, y);
        ctx.lineTo(x + 5, y + 64);
      }
      ctx.stroke();

      // Diagonal pouring grain chute between upper and mid terrace
      ctx.save();
      ctx.strokeStyle = "rgba(62, 54, 44, 0.72)";
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(x + 44, 168);
      ctx.lineTo(x + 210, 304);
      ctx.stroke();
      ctx.strokeStyle = "rgba(229, 185, 96, 0.25)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 44, 160);
      ctx.lineTo(x + 210, 296);
      ctx.stroke();
      ctx.restore();

      // Falling pixel grain stream from chute spout
      const spoutX = x + 212;
      pxRect(spoutX - 2, 304, 4, H - 304, "rgba(229, 185, 96, 0.26)");
      const grainOffset = Math.floor((worldTime * 110) % 24);
      for (let gy = 304 + grainOffset; gy < H; gy += 24) {
        pxRect(spoutX - 4, gy, 8, 6, "rgba(247, 214, 128, 0.52)");
      }
    }

    // Overhead animated pixel conveyor belt carrying golden grain
    const beltY = 66;
    pxRect(0, beltY, W, 10, "#14181f");
    pxRect(0, beltY + 8, W, 2, "#8b775c");
    const beltScroll = (worldTime * 75 - cam.x * 0.28) % 36;
    for (let x = beltScroll - 36; x < W + 36; x += 36) {
      pxRect(x, beltY - 4, 16, 4, "#c99b44");
      pxRect(x + 4, beltY - 6, 8, 2, "#f0cf7b");
    }

    // Floating pixel grain dust motes
    for (const m of DUST_MOTES) {
      const mx = (m.x + worldTime * m.drift - cam.x * 0.18 + 2048) % W;
      const my = (m.y + worldTime * m.speed) % H;
      const alpha = 0.18 + 0.14 * Math.sin(worldTime * 2 + m.phase);
      pxRect(mx, my, 2, 2, `rgba(245, 206, 126, ${alpha.toFixed(3)})`);
    }
  }

  function drawPlatform(p, isMoving = false) {
    // Crisp pixel-art metal platform slab
    pxRect(p.x, p.y, p.w, p.h, isMoving ? "#1f3245" : "#252b35");

    // Recessed metal grating / concrete panel texture
    if (p.h >= 24) {
      for (let sx = p.x + 12; sx < p.x + p.w - 12; sx += 24) {
        pxRect(sx, p.y + 10, 12, p.h - 16, isMoving ? "#162433" : "#1c2028");
        pxRect(sx, p.y + 10, 12, 2, isMoving ? "#314e6b" : "#3a4250");
      }
    }

    // Pixel top deck lip (brass steel for static, cyan gantry rail for moving)
    pxRect(p.x, p.y, p.w, 6, isMoving ? "#2de2e6" : "#e5b960");
    pxRect(p.x, p.y, p.w, 2, isMoving ? "#8ef7f9" : "#f7dc94");
    pxRect(p.x, p.y + 6, p.w, 2, "#14181f");

    // Moving gantry hazard chevrons
    if (isMoving) {
      for (let sx = p.x + 6; sx < p.x + p.w - 10; sx += 16) {
        pxRect(sx, p.y + p.h - 8, 8, 4, "#e5b960");
      }
    }

    // Corner pixel bolts & bottom shadow edge
    pxRect(p.x, p.y + p.h - 2, p.w, 2, "#0d1015");
    pxRect(p.x + 4, p.y + 10, 4, 4, "#8a98ab");
    pxRect(p.x + p.w - 8, p.y + 10, 4, 4, "#8a98ab");
    if (p.h >= 36) {
      pxRect(p.x + 4, p.y + p.h - 10, 4, 4, "#8a98ab");
      pxRect(p.x + p.w - 8, p.y + p.h - 10, 4, 4, "#8a98ab");
    }
  }

  function drawSpikes(sp) {
    const count = Math.max(1, Math.floor(sp.w / 16));
    const sw = sp.w / count;
    ctx.fillStyle = "#ff3864";
    for (let i = 0; i < count; i++) {
      ctx.beginPath();
      ctx.moveTo(sp.x + i * sw, sp.y + sp.h);
      ctx.lineTo(sp.x + i * sw + sw / 2, sp.y);
      ctx.lineTo(sp.x + (i + 1) * sw, sp.y + sp.h);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawSaw(saw) {
    ctx.save();
    ctx.translate(saw.x, saw.y);
    ctx.rotate(saw.angle);
    ctx.fillStyle = "#ff3864";
    const teeth = 10;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i * Math.PI) / teeth;
      const rad = i % 2 === 0 ? saw.r : saw.r * 0.65;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#182230";
    ctx.beginPath();
    ctx.arc(0, 0, saw.r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#e5b960";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function drawGoal(g) {
    const pulse = 0.5 + 0.5 * Math.sin(worldTime * 5);
    ctx.save();
    // Glow
    ctx.fillStyle = `rgba(45, 226, 230, ${0.14 + pulse * 0.14})`;
    ctx.fillRect(g.x - 10, g.y - 10, g.w + 20, g.h + 20);

    // Frame
    ctx.fillStyle = "#132030";
    ctx.fillRect(g.x, g.y, g.w, g.h);
    ctx.strokeStyle = "#e5b960";
    ctx.lineWidth = 4;
    ctx.strokeRect(g.x, g.y, g.w, g.h);

    // Energy core
    const grad = ctx.createLinearGradient(g.x, g.y, g.x + g.w, g.y + g.h);
    grad.addColorStop(0, "#2de2e6");
    grad.addColorStop(0.5, "#e5b960");
    grad.addColorStop(1, "#ff3864");
    ctx.globalAlpha = 0.65 + pulse * 0.25;
    ctx.fillStyle = grad;
    ctx.fillRect(g.x + 8, g.y + 8, g.w - 16, g.h - 16);
    ctx.restore();
  }

  function drawPlayer() {
    ctx.save();
    if (player.invuln > 0 && Math.floor(player.invuln * 16) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    const cx = player.x + player.w / 2;
    const cy = player.y + player.h / 2;

    // Legs
    const legSwing = player.grounded && Math.abs(player.vx) > 20 ? Math.sin(player.runCycle) * 5 : 0;
    ctx.fillStyle = "#121a26";
    ctx.fillRect(cx - 8 + legSwing, player.y + player.h - 8, 6, 8);
    ctx.fillRect(cx + 2 - legSwing, player.y + player.h - 8, 6, 8);

    // Body (brass runner chassis)
    ctx.fillStyle = player.dashTimer > 0 ? "#2de2e6" : "#e5b960";
    ctx.beginPath();
    ctx.roundRect(player.x, player.y, player.w, player.h - 6, 7);
    ctx.fill();

    // Visor
    ctx.fillStyle = "#0e1722";
    const vx = player.facing > 0 ? player.x + 12 : player.x + 3;
    ctx.fillRect(vx, player.y + 8, 13, 9);

    ctx.fillStyle = player.dashTimer > 0 ? "#ff3864" : "#2de2e6";
    ctx.fillRect(vx + (player.facing > 0 ? 4 : 2), player.y + 10, 7, 5);

    // Exhaust fin
    ctx.fillStyle = "#ff3864";
    const fx = player.facing > 0 ? player.x - 5 : player.x + player.w;
    ctx.fillRect(fx, player.y + 16, 5, 10);

    ctx.restore();
  }

  function drawTachometer() {
    const cx = 88;
    const cy = H - 72;
    const r = 56;
    const startA = Math.PI * 0.78;
    const endA = Math.PI * 2.22;
    const frac = Math.max(0, Math.min(1, rpm / 9000));
    const needleA = startA + (endA - startA) * frac;

    ctx.save();
    // Dial backing
    ctx.fillStyle = "rgba(12, 18, 28, 0.86)";
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(229, 185, 96, 0.55)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Colored arcs
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#2de2e6";
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, startA, startA + (endA - startA) * 0.62);
    ctx.stroke();

    ctx.strokeStyle = "#e5b960";
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, startA + (endA - startA) * 0.62, startA + (endA - startA) * 0.82);
    ctx.stroke();

    ctx.strokeStyle = "#ff3864";
    ctx.beginPath();
    ctx.arc(cx, cy, r - 6, startA + (endA - startA) * 0.82, endA);
    ctx.stroke();

    // Ticks
    ctx.strokeStyle = "rgba(238, 242, 247, 0.7)";
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 9; i++) {
      const a = startA + (endA - startA) * (i / 9);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 15), cy + Math.sin(a) * (r - 15));
      ctx.lineTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
      ctx.stroke();
    }

    // Needle
    ctx.strokeStyle = frac > 0.82 ? "#ff3864" : "#eef2f7";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(needleA) * (r - 12), cy + Math.sin(needleA) * (r - 12));
    ctx.stroke();

    ctx.fillStyle = "#e5b960";
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();

    // Readout
    const nearRedline = rpm > 7200;
    ctx.fillStyle = nearRedline && Math.floor(worldTime * 10) % 2 === 0 ? "#ff3864" : "#eef2f7";
    ctx.font = "700 11px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText(`${Math.round(rpm)} RPM`, cx, cy + 28);
    ctx.fillStyle = nearRedline ? "#ff3864" : player.dashCooldown <= 0 ? "#2de2e6" : "#8ea0b8";
    ctx.font = "700 9px sans-serif";
    ctx.fillText(nearRedline ? "REDLINE LIMIT!" : player.dashCooldown <= 0 ? "BOOST READY" : "CHARGING", cx, cy + 41);
    ctx.restore();
  }

  function render() {
    drawBackground();
    if (!level) return;

    ctx.save();
    const sx = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    // Single-screen camera: fit the entire level inside the canvas
    const viewScale = Math.min(W / level.width, H / level.height);
    const offsetX = Math.round((W - level.width * viewScale) / 2);
    const offsetY = Math.round((H - level.height * viewScale) / 2);
    ctx.translate(offsetX + sx, offsetY + sy);
    ctx.scale(viewScale, viewScale);

    for (const p of level.platforms) drawPlatform(p, false);
    for (const m of level.moving) drawPlatform(m, true);

    for (const sp of level.springs) {
      const lift = sp.bounce * 8;
      ctx.fillStyle = "#e5b960";
      ctx.fillRect(sp.x, sp.y - lift, sp.w, sp.h + lift);
      ctx.fillStyle = "#ff3864";
      ctx.fillRect(sp.x + 4, sp.y - lift, sp.w - 8, 5);
    }

    for (const cp of level.checkpoints) {
      ctx.fillStyle = "#3a4c66";
      ctx.fillRect(cp.x - 3, cp.y, 6, 50);
      ctx.fillStyle = cp.active ? "#2de2e6" : "#8ea0b8";
      ctx.beginPath();
      ctx.moveTo(cp.x + 3, cp.y + 4);
      ctx.lineTo(cp.x + 26, cp.y + 13);
      ctx.lineTo(cp.x + 3, cp.y + 22);
      ctx.closePath();
      ctx.fill();
    }

    // Interactive grain-elevator machinery (valves & turbo levers)
    if (level.machines) {
      const pCx = player.x + player.w / 2;
      const pCy = player.y + player.h / 2;
      for (const m of level.machines) {
        const mx = m.x + m.w / 2;
        const my = m.y + m.h / 2;
        const near = Math.hypot(pCx - mx, pCy - my) < 58;

        // Pedestal housing
        pxRect(m.x + 4, m.y + 16, 28, 30, "#14181f");
        pxRect(m.x + 6, m.y + 18, 24, 26, "#2f3845");
        pxRect(m.x + 6, m.y + 18, 24, 2, "#607285");
        // Status lamp
        pxRect(m.x + 14, m.y + 24, 8, 8, "#14181f");
        pxRect(m.x + 16, m.y + 26, 4, 4, m.active ? "#2de2e6" : "#ff3864");

        if (m.kind === "valve") {
          // Spinning pixel valve wheel
          pxRect(m.x + 16, m.y + 2, 4, 16, "#718096");
          const wheelColor = m.active ? "#2de2e6" : "#d9304f";
          pxRect(m.x + 6, m.y + 4, 24, 4, wheelColor);
          pxRect(m.x + 10, m.y + 2, 16, 2, m.active ? "#9cf8fa" : "#ff6b85");
        } else {
          // Turbo lever arm
          const lean = m.active ? 8 : -8;
          pxRect(m.x + 16 + Math.min(0, lean), m.y + 2, 4, 16, "#8a98ab");
          pxRect(m.x + 12 + lean, m.y - 2, 12, 6, m.active ? "#2de2e6" : "#e5b960");
        }

        // Interaction prompt when player is nearby
        if (near) {
          const text = `[E] ${m.label}`;
          ctx.font = "700 10px ui-monospace, monospace";
          ctx.textAlign = "center";
          const tw = ctx.measureText(text).width + 12;
          pxRect(mx - tw / 2, m.y - 26, tw, 16, "rgba(12, 18, 28, 0.9)");
          ctx.fillStyle = m.active ? "#2de2e6" : "#e5b960";
          ctx.fillText(text, mx, m.y - 14);
        }
      }
    }

    for (const c of level.cells) {
      if (c.taken) continue;
      const bob = Math.sin(worldTime * 4 + c.x * 0.02) * 4;
      ctx.save();
      ctx.translate(c.x, c.y + bob);
      ctx.fillStyle = "#e5b960";
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2de2e6";
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const sp of level.spikes) drawSpikes(sp);
    for (const saw of level.saws) drawSaw(saw);

    // Clogged auger hoppers (dangerous environmental obstacles)
    if (level.augers) {
      for (const ag of level.augers) {
        const jamShake = Math.sin(worldTime * 38 + ag.x) * 1.5;
        const ax = ag.x + jamShake;
        // Funnel mouth & base housing
        pxRect(ax - 2, ag.y, ag.w + 4, 8, "#3a4250");
        pxRect(ax, ag.y + 8, ag.w, ag.h - 8, "#181d25");
        pxRect(ax + 4, ag.y + 10, ag.w - 8, ag.h - 14, "#2a201b");

        // Clogged golden grain mound + helical auger screw teeth
        pxRect(ax + 6, ag.y + 6, ag.w - 12, 6, "#c99b44");
        const screwShift = Math.floor((worldTime * 18) % 8);
        for (let sx = ax + 6 + screwShift; sx < ax + ag.w - 8; sx += 8) {
          pxRect(sx, ag.y + 12, 4, 14, "#a6b2c2");
          pxRect(sx + 2, ag.y + 14, 2, 10, "#ff3864");
        }

        // Pulsing red jam warning lamp
        const warn = Math.floor(worldTime * 8) % 2 === 0;
        pxRect(ax + ag.w / 2 - 4, ag.y - 8, 8, 6, "#14181f");
        pxRect(ax + ag.w / 2 - 2, ag.y - 6, 4, 4, warn ? "#ff3864" : "#6b1b2d");
      }
    }

    // Coupled flywheels connected by visible mechanical drive shafts
    if (level.chutes && level.chutes.length > 0) {
      // Draw connecting shafts first (behind flywheels)
      for (let i = 0; i < level.chutes.length - 1; i++) {
        const a = level.chutes[i];
        const b = level.chutes[i + 1];
        const ax = a.x;
        const ay = a.bottomY - 38;
        const bx = b.x;
        const by = b.bottomY - 38;
        const active = a.synced || b.synced;

        ctx.save();
        // Outer dark steel shaft casing
        ctx.strokeStyle = "#181d25";
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Inner steel drive rod
        ctx.strokeStyle = active ? "#2de2e6" : "#6c7a8d";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Specular animated torque bands sliding along the shaft
        ctx.strokeStyle = active ? "#9cf8fa" : "#e5b960";
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 14]);
        ctx.lineDashOffset = -worldTime * (active ? 90 : 35);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.setLineDash([]);

        // Midpoint brass coupler flange
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        pxRect(mx - 6, my - 9, 12, 18, "#14181f");
        pxRect(mx - 4, my - 7, 8, 14, "#e5b960");
        ctx.restore();
      }

      // Draw spoked rotating flywheel centered on each chute tachometer
      for (const ch of level.chutes) {
        const fx = ch.x;
        const fy = ch.bottomY - 38;
        const fr = 40;
        const angle = ch.wheelAngle || 0;

        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(angle);

        // Heavy outer rim
        ctx.strokeStyle = "#14181f";
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.arc(0, 0, fr, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = ch.synced ? "#2de2e6" : "#7c6b4f";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(0, 0, fr, 0, Math.PI * 2);
        ctx.stroke();

        // 6 industrial spokes
        ctx.strokeStyle = ch.synced ? "#8ef7f9" : "#e5b960";
        ctx.lineWidth = 4;
        for (let s = 0; s < 6; s++) {
          const sa = (s * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(sa) * (fr - 3), Math.sin(sa) * (fr - 3));
          ctx.stroke();
        }
        ctx.restore();

        // Real-time RPM badge mounted on each flywheel
        if (ch.flash > 0) {
          ctx.save();
          ctx.globalAlpha = ch.flash;
          ctx.strokeStyle = "#2de2e6";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(fx, fy, fr + (1 - ch.flash) * 44, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        const rpmText = `${Math.round(ch.rpm)} RPM`;
        ctx.font = "700 10px ui-monospace, monospace";
        ctx.textAlign = "center";
        const rw = ctx.measureText(rpmText).width + 10;
        pxRect(fx - rw / 2, fy + fr + 6, rw, 14, "rgba(12, 18, 28, 0.92)");
        ctx.fillStyle = ch.synced ? "#2de2e6" : "#f7dc94";
        ctx.fillText(rpmText, fx, fy + fr + 17);
      }
    }

    // Silo-chute tachometer mechanisms (main gameplay mechanic)
    if (level.chutes) {
      const pCx = player.x + player.w / 2;
      const pCy = player.y + player.h / 2;
      for (const ch of level.chutes) {
        const frac = Math.max(0, Math.min(1, ch.rpm / ch.targetRpm));
        const near = Math.abs(pCx - ch.x) < 46 && pCy >= ch.topY && pCy <= ch.bottomY + 12;

        // Overhead silo chute funnel
        pxRect(ch.x - 22, ch.topY, 44, 24, "#252b35");
        pxRect(ch.x - 16, ch.topY + 24, 32, 16, "#343d4b");
        pxRect(ch.x - 10, ch.topY + 40, 20, 12, "#181d24");

        // Falling golden grain stream
        const streamCol = ch.synced ? "rgba(45, 226, 230, 0.36)" : "rgba(229, 185, 96, 0.34)";
        pxRect(ch.x - 8, ch.topY + 52, 16, ch.bottomY - ch.topY - 52, streamCol);
        const offset = Math.floor(ch.grainPhase % 28);
        const kernelCol = ch.synced ? "#8ef7f9" : "#f7dc94";
        for (let gy = ch.topY + 52 + offset; gy < ch.bottomY - 6; gy += 28) {
          pxRect(ch.x - 6, gy, 4, 8, kernelCol);
          pxRect(ch.x + 2, gy + 10, 4, 8, kernelCol);
        }

        // Chute-mounted tachometer dial near platform level
        const dx = ch.x;
        const dy = ch.bottomY - 38;
        ctx.save();
        ctx.fillStyle = "rgba(12, 18, 28, 0.92)";
        ctx.beginPath();
        ctx.arc(dx, dy, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ch.synced ? "#2de2e6" : "#e5b960";
        ctx.lineWidth = 3;
        ctx.stroke();

        // Dial progress arc
        const sA = Math.PI * 0.78;
        const eA = sA + Math.PI * 1.44 * frac;
        ctx.strokeStyle = ch.synced ? "#2de2e6" : frac > 0.75 ? "#ff3864" : "#e5b960";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(dx, dy, 12, sA, eA);
        ctx.stroke();

        // Needle
        const nA = sA + Math.PI * 1.44 * frac;
        ctx.strokeStyle = "#eef2f7";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(dx, dy);
        ctx.lineTo(dx + Math.cos(nA) * 11, dy + Math.sin(nA) * 11);
        ctx.stroke();
        ctx.restore();

        // Prompt if unsynced and nearby
        if (!ch.synced && near) {
          const text = "STAND / [E] SYNC CHUTE";
          ctx.font = "700 10px ui-monospace, monospace";
          ctx.textAlign = "center";
          const tw = ctx.measureText(text).width + 12;
          pxRect(dx - tw / 2, dy - 38, tw, 16, "rgba(12, 18, 28, 0.9)");
          ctx.fillStyle = "#e5b960";
          ctx.fillText(text, dx, dy - 26);
        }
      }
    }

    drawGoal(level.goal);

    // Tutorial signposts (shown on Calibration Bay)
    if (level.signs) {
      ctx.font = "700 11px ui-monospace, monospace";
      ctx.textAlign = "center";
      for (const sg of level.signs) {
        const tw = ctx.measureText(sg.text).width + 14;
        pxRect(sg.x - tw / 2, sg.y - 14, tw, 18, "rgba(12, 18, 28, 0.88)");
        ctx.fillStyle = "#e5b960";
        ctx.fillText(sg.text, sg.x, sg.y - 1);
      }
    }
    if (level.chutes) {
      const syncedCount = level.chutes.filter((c) => c.synced).length;
      if (syncedCount < level.chutes.length) {
        const gText = `SYNC CHUTES ${syncedCount}/${level.chutes.length}`;
        ctx.font = "700 12px ui-monospace, monospace";
        ctx.textAlign = "center";
        const gx = level.goal.x + level.goal.w / 2;
        const gy = level.goal.y - 16;
        const tw = ctx.measureText(gText).width + 14;
        pxRect(gx - tw / 2, gy - 14, tw, 18, "rgba(12, 18, 28, 0.92)");
        ctx.fillStyle = "#ff3864";
        ctx.fillText(gText, gx, gy);
      }
    }
    drawPlayer();

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // Floating alignment popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.life -= 0.016;
      pop.y -= 0.45;
      if (pop.life <= 0) {
        popups.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.font = "800 13px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#0b1018";
      ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
    ctx.restore();

    drawTachometer();

    // Multiple adjustable silo-chute tachometer dials
    if (level.chutes) {
      level.chutes.forEach((ch, i) => {
        const cx = 192 + i * 94;
        const cy = H - 56;
        const r = 30;
        const startA = Math.PI * 0.78;
        const endA = Math.PI * 2.22;
        const frac = Math.max(0, Math.min(1, ch.rpm / Math.max(1, ch.targetRpm)));
        const nA = startA + (endA - startA) * frac;

        ctx.save();
        ctx.fillStyle = "rgba(12, 18, 28, 0.88)";
        ctx.beginPath();
        ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = ch.synced ? "#2de2e6" : "rgba(229, 185, 96, 0.6)";
        ctx.lineWidth = 2;
        ctx.stroke();

        // Dial arc
        ctx.lineWidth = 4;
        ctx.strokeStyle = "rgba(142, 160, 184, 0.25)";
        ctx.beginPath();
        ctx.arc(cx, cy, r - 4, startA, endA);
        ctx.stroke();

        ctx.strokeStyle = ch.synced ? "#2de2e6" : frac > 0.78 ? "#ff3864" : "#e5b960";
        ctx.beginPath();
        ctx.arc(cx, cy, r - 4, startA, nA);
        ctx.stroke();

        // Needle
        ctx.strokeStyle = "#eef2f7";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(nA) * (r - 9), cy + Math.sin(nA) * (r - 9));
        ctx.stroke();

        ctx.fillStyle = ch.synced ? "#2de2e6" : "#e5b960";
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fill();

        // Labels & real-time RPM + adjustable speed readout
        ctx.textAlign = "center";
        ctx.font = "700 9px ui-monospace, monospace";
        ctx.fillStyle = ch.synced ? "#2de2e6" : "#f7dc94";
        ctx.fillText(`${Math.round(ch.rpm)} RPM`, cx, cy + 14);
        ctx.fillStyle = "#eef2f7";
        ctx.font = "700 8px ui-monospace, monospace";
        ctx.fillText(`C${i + 1} ${(ch.speedMult ?? 1).toFixed(1)}x [${i + 1}]`, cx, cy + 25);
        ctx.restore();
      });
    }

    // Stage banner in bottom-right
    ctx.fillStyle = "rgba(142, 160, 184, 0.78)";
    ctx.font = "700 11px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(level.name, W - 18, H - 18);
  }

  // --- Loop ---
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Initialize first frame behind the title overlay
  loadStage(0);
  requestAnimationFrame(loop);
})();
