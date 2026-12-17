/* Sound labs for the "Карта" view. Everything is synthesized with the Web Audio API:
   no audio files. The AudioContext is created on the first click or key press. */
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  if (!$('jump-canvas')) return;

  /* ---------- saved lab settings (this browser only) ---------- */
  const KEY = 'igz.labs.v1';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { saved = {}; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* storage is optional */ } };

  /* ---------- audio core ---------- */
  let ctx = null;
  let master = null;

  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
      master = ctx.createGain();
      master.gain.value = 0.6;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.15;
      master.connect(limiter);
      limiter.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  const noiseCache = {};
  function noise(seconds) {
    const a = ctx;
    if (!noiseCache[seconds]) {
      const buf = a.createBuffer(1, Math.floor(a.sampleRate * seconds), a.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      noiseCache[seconds] = buf;
    }
    const src = a.createBufferSource();
    src.buffer = noiseCache[seconds];
    return src;
  }

  /* Short percussive envelope: silence -> peak -> silence. */
  function envelope(gainNode, t, peak, attack, decay) {
    gainNode.gain.setValueAtTime(0.0001, t);
    gainNode.gain.exponentialRampToValueAtTime(peak, t + attack);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  const mapHidden = () => $('view-map').hidden;

  /* =====================================================================
     Lab 1. Jumper: a tiny runner where the jump sound is designed by sliders
     ===================================================================== */
  const jump = Object.assign({ wave: 'square', freq: 300, slide: 1, len: 0.18 }, saved.jump);
  let jumpSoundOn = true;

  const JUMP_PRESETS = {
    spring: { wave: 'square', freq: 300, slide: 1, len: 0.18 },
    robot: { wave: 'sawtooth', freq: 140, slide: -0.6, len: 0.32 },
    frog: { wave: 'triangle', freq: 520, slide: 1.4, len: 0.12 },
    drop: { wave: 'sine', freq: 900, slide: -1.5, len: 0.15 }
  };

  function soundJump(force) {
    const a = audio();
    if (!a || (!jumpSoundOn && !force)) return;
    const t = a.currentTime;
    const osc = a.createOscillator();
    osc.type = jump.wave;
    osc.frequency.setValueAtTime(jump.freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, jump.freq * Math.pow(2, jump.slide)), t + jump.len);
    const g = a.createGain();
    const loud = jump.wave === 'square' || jump.wave === 'sawtooth' ? 0.16 : 0.34;
    envelope(g, t, loud, 0.008, jump.len);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + jump.len + 0.05);
  }

  function soundLand() {
    const a = audio();
    if (!a || !jumpSoundOn) return;
    const t = a.currentTime;
    const osc = a.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.1);
    const g = a.createGain();
    envelope(g, t, 0.5, 0.004, 0.12);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.2);

    const n = noise(1);
    const lp = a.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    const ng = a.createGain();
    envelope(ng, t, 0.25, 0.002, 0.06);
    n.connect(lp);
    lp.connect(ng);
    ng.connect(master);
    n.start(t);
    n.stop(t + 0.1);
  }

  const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];
  function soundCoin(combo) {
    const a = audio();
    if (!a || !jumpSoundOn) return;
    const t = a.currentTime;
    const ratio = Math.pow(2, MAJOR[Math.min(combo, MAJOR.length - 1)] / 12);
    [[988, 0, 0.07], [1319, 0.07, 0.25]].forEach(([f, at, dur]) => {
      const osc = a.createOscillator();
      osc.type = 'square';
      osc.frequency.value = f * ratio;
      const g = a.createGain();
      envelope(g, t + at, 0.1, 0.004, dur);
      osc.connect(g);
      g.connect(master);
      osc.start(t + at);
      osc.stop(t + at + dur + 0.05);
    });
  }

  const cv = $('jump-canvas');
  const g2 = cv.getContext('2d');
  const W = 720, H = 220, GROUND = 176, PX = 150, SIZE = 34;
  const game = { y: GROUND - SIZE, vy: 0, onGround: true, started: false, coins: [], spawn: 0.8, combo: 0, score: 0, scroll: 0, squash: 0 };

  function doJump() {
    audio();
    game.started = true;
    if (game.onGround) {
      game.vy = -620;
      game.onGround = false;
      soundJump();
    }
  }

  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    cv.focus({ preventScroll: true });
    doJump();
  });
  cv.addEventListener('click', () => audio());
  cv.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      if (!e.repeat) doJump();
    }
  });

  function update(dt) {
    if (!game.started) return;
    game.scroll = (game.scroll + 220 * dt) % 40;
    if (!game.onGround) {
      game.vy += 1800 * dt;
      game.y += game.vy * dt;
      if (game.y >= GROUND - SIZE) {
        game.y = GROUND - SIZE;
        game.vy = 0;
        game.onGround = true;
        game.squash = 1;
        soundLand();
      }
    }
    game.squash = Math.max(0, game.squash - dt * 6);
    game.spawn -= dt;
    if (game.spawn <= 0) {
      game.spawn = 0.9 + Math.random() * 1.2;
      game.coins.push({ x: W + 20, y: 70 + Math.random() * 50 });
    }
    for (const c of game.coins) {
      c.x -= 220 * dt;
      const nx = Math.max(PX, Math.min(c.x, PX + SIZE));
      const ny = Math.max(game.y, Math.min(c.y, game.y + SIZE));
      if ((c.x - nx) ** 2 + (c.y - ny) ** 2 < 100) {
        c.got = true;
        soundCoin(game.combo);
        game.combo++;
        game.score++;
      } else if (!c.missed && c.x < PX - 30) {
        c.missed = true;
        game.combo = 0;
      }
    }
    game.coins = game.coins.filter((c) => c.x > -20 && !c.got);
  }

  function draw() {
    g2.fillStyle = '#0e1116';
    g2.fillRect(0, 0, W, H);

    g2.fillStyle = '#2a313d';
    g2.fillRect(0, GROUND, W, 2);
    for (let x = -game.scroll; x < W; x += 40) g2.fillRect(x, GROUND + 14, 18, 3);

    g2.fillStyle = '#f2c21d';
    for (const c of game.coins) {
      g2.beginPath();
      g2.arc(c.x, c.y, 9, 0, Math.PI * 2);
      g2.fill();
    }

    const sq = game.squash * 6;
    const px = PX - sq / 2, py = game.y + sq, pw = SIZE + sq, ph = SIZE - sq;
    g2.fillStyle = '#ff6444';
    g2.beginPath();
    if (g2.roundRect) g2.roundRect(px, py, pw, ph, 7); else g2.rect(px, py, pw, ph);
    g2.fill();
    g2.fillStyle = '#0e1116';
    g2.fillRect(px + pw - 14, py + 9, 4, 7);
    g2.fillRect(px + pw - 7, py + 9, 4, 7);

    g2.font = '600 14px "JetBrains Mono", ui-monospace, Consolas, monospace';
    g2.textBaseline = 'top';
    g2.fillStyle = '#9aa4b4';
    g2.textAlign = 'left';
    g2.fillText('Монеты: ' + game.score + '   Серия: ' + game.combo, 14, 12);
    if (!game.started) {
      g2.fillStyle = '#eef1f5';
      g2.textAlign = 'center';
      g2.font = '600 17px "Golos Text", "Segoe UI", sans-serif';
      g2.fillText('Кликни сюда или нажми пробел, чтобы прыгнуть', W / 2, 84);
    }
  }

  let last = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.033, (ts - last) / 1000 || 0);
    last = ts;
    if (mapHidden()) return;
    update(dt);
    draw();
  }
  requestAnimationFrame(frame);

  /* Jump controls */
  const waveButtons = Array.from(document.querySelectorAll('[data-wave]'));
  function syncJumpUI() {
    waveButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wave === jump.wave)));
    $('jump-freq').value = jump.freq;
    $('jump-slide').value = jump.slide;
    $('jump-len').value = jump.len;
    $('jump-freq-o').textContent = Math.round(jump.freq) + ' Гц';
    $('jump-slide-o').textContent = (jump.slide > 0 ? '+' : '') + Number(jump.slide).toFixed(1).replace('.', ',') + ' окт.';
    $('jump-len-o').textContent = Math.round(jump.len * 1000) + ' мс';
  }
  function jumpChanged(preview) {
    saved.jump = jump;
    save();
    syncJumpUI();
    if (preview) soundJump(true);
  }
  waveButtons.forEach((b) => b.addEventListener('click', () => { jump.wave = b.dataset.wave; jumpChanged(true); }));
  [['jump-freq', 'freq'], ['jump-slide', 'slide'], ['jump-len', 'len']].forEach(([id, key]) => {
    $(id).addEventListener('input', () => { jump[key] = Number($(id).value); jumpChanged(false); });
    $(id).addEventListener('change', () => soundJump(true));
  });
  document.querySelectorAll('[data-jump-preset]').forEach((b) => b.addEventListener('click', () => {
    Object.assign(jump, JUMP_PRESETS[b.dataset.jumpPreset]);
    jumpChanged(true);
  }));
  $('jump-sound').addEventListener('click', () => {
    jumpSoundOn = !jumpSoundOn;
    $('jump-sound').setAttribute('aria-pressed', String(jumpSoundOn));
    $('jump-sound').textContent = jumpSoundOn ? 'Звук включён' : 'Звук выключен';
    audio();
  });
  syncJumpUI();

  /* =====================================================================
     Lab 2. Gunshot from three layers: click + body + tail
     ===================================================================== */
  const shot = Object.assign({ click: true, body: true, tail: true, clickV: 3500, bodyV: 170, tailV: 0.7 }, saved.shot);

  const SHOT_PRESETS = {
    pistol: { click: true, body: true, tail: true, clickV: 3500, bodyV: 170, tailV: 0.5 },
    cannon: { click: true, body: true, tail: true, clickV: 1800, bodyV: 95, tailV: 1.6 },
    silenced: { click: false, body: true, tail: true, clickV: 3500, bodyV: 240, tailV: 0.18 }
  };

  const shotLayers = {
    click(a, t) {
      const n = noise(1);
      const bp = a.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = shot.clickV;
      bp.Q.value = 0.9;
      const g = a.createGain();
      envelope(g, t, 0.9, 0.001, 0.025);
      n.connect(bp);
      bp.connect(g);
      g.connect(master);
      n.start(t);
      n.stop(t + 0.06);
    },
    body(a, t) {
      const osc = a.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(shot.bodyV, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, shot.bodyV * 0.28), t + 0.14);
      const g = a.createGain();
      envelope(g, t, 0.95, 0.002, 0.22);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.3);
    },
    tail(a, t) {
      const n = noise(3);
      const lp = a.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2600, t);
      lp.frequency.exponentialRampToValueAtTime(260, t + shot.tailV);
      const g = a.createGain();
      envelope(g, t + 0.01, 0.3, 0.01, shot.tailV);
      n.connect(lp);
      lp.connect(g);
      g.connect(master);
      n.start(t + 0.01);
      n.stop(t + shot.tailV + 0.1);
    }
  };

  function fire(only) {
    const a = audio();
    if (!a) return;
    const t = a.currentTime + 0.01;
    for (const name of ['click', 'body', 'tail']) {
      if (only ? only === name : shot[name]) shotLayers[name](a, t);
    }
  }

  function syncShotUI() {
    const span = 2; /* seconds shown on the timeline */
    const lengths = { click: 0.03, body: 0.24, tail: shot.tailV };
    for (const name of ['click', 'body', 'tail']) {
      $('shot-' + name + '-on').checked = shot[name];
      $('shot-' + name + '-row').classList.toggle('off', !shot[name]);
      $('shot-' + name + '-bar').style.width = (lengths[name] / span) * 100 + '%';
      $('shot-' + name + '-val').value = shot[name + 'V'];
    }
    $('shot-click-o').textContent = Math.round(shot.clickV) + ' Гц';
    $('shot-body-o').textContent = Math.round(shot.bodyV) + ' Гц';
    $('shot-tail-o').textContent = Number(shot.tailV).toFixed(2).replace('.', ',') + ' с';
  }
  function shotChanged() {
    saved.shot = shot;
    save();
    syncShotUI();
  }
  for (const name of ['click', 'body', 'tail']) {
    $('shot-' + name + '-on').addEventListener('change', (e) => { shot[name] = e.target.checked; shotChanged(); fire(); });
    $('shot-' + name + '-val').addEventListener('input', (e) => { shot[name + 'V'] = Number(e.target.value); shotChanged(); });
    $('shot-' + name + '-val').addEventListener('change', () => fire(name));
    $('shot-' + name + '-solo').addEventListener('click', () => fire(name));
  }
  $('shot-fire').addEventListener('click', () => fire());
  document.querySelectorAll('[data-shot-preset]').forEach((b) => b.addEventListener('click', () => {
    Object.assign(shot, SHOT_PRESETS[b.dataset.shotPreset]);
    shotChanged();
    fire();
  }));
  syncShotUI();

  /* =====================================================================
     Lab 3. Footsteps: one file repeated vs. variations
     ===================================================================== */
  let stepBuffers = null;

  /* Five slightly different "recordings" of one footstep. */
  function buildSteps(a) {
    const sr = a.sampleRate;
    const out = [];
    for (let v = 0; v < 5; v++) {
      const len = Math.floor(sr * 0.16);
      const buf = a.createBuffer(1, len, sr);
      const d = buf.getChannelData(0);
      const alpha = 0.08 + v * 0.045;
      const tau = 0.018 + v * 0.006;
      const thump = 85 + v * 14;
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        lp += alpha * (Math.random() * 2 - 1 - lp);
        const e = Math.min(1, t / 0.002) * Math.exp(-t / tau);
        d[i] = lp * e * 2.2 + Math.sin(2 * Math.PI * thump * t) * Math.exp(-t / 0.03) * 0.5;
      }
      out.push(buf);
    }
    return out;
  }

  const stepCells = Array.from(document.querySelectorAll('#steps-viz i'));
  let stepTimers = [];

  function runSteps(vary) {
    const a = audio();
    if (!a) return;
    stepBuffers = stepBuffers || buildSteps(a);
    stepTimers.forEach(clearTimeout);
    stepTimers = [];
    stepCells.forEach((c) => { c.textContent = '·'; c.style.transform = ''; c.classList.remove('hit'); });

    const t0 = a.currentTime + 0.08;
    const count = Number($('steps-n').value);
    const spread = Number($('steps-pitch').value) / 100;
    const volSpread = Number($('steps-vol').value);
    let prev = -1;
    for (let i = 0; i < 8; i++) {
      let idx = 0, rate = 1, db = 0;
      if (vary) {
        do { idx = Math.floor(Math.random() * count); } while (count > 1 && idx === prev);
        prev = idx;
        rate = 1 + (Math.random() * 2 - 1) * spread;
        db = -Math.random() * volSpread;
      }
      const src = a.createBufferSource();
      src.buffer = stepBuffers[idx];
      src.playbackRate.value = rate;
      const g = a.createGain();
      g.gain.value = 0.9 * Math.pow(10, db / 20);
      src.connect(g);
      g.connect(master);
      const when = t0 + i * 0.3;
      src.start(when);
      stepTimers.push(setTimeout(() => {
        const cell = stepCells[i];
        cell.textContent = String(idx + 1);
        cell.style.transform = 'translateY(' + Math.max(-22, Math.min(22, -(rate - 1) * 110)) + 'px)';
        cell.classList.add('hit');
        stepTimers.push(setTimeout(() => cell.classList.remove('hit'), 170));
      }, (when - a.currentTime) * 1000));
    }
  }

  function syncStepsUI() {
    $('steps-n-o').textContent = $('steps-n').value;
    $('steps-pitch-o').textContent = '±' + $('steps-pitch').value + ' %';
    $('steps-vol-o').textContent = '−' + $('steps-vol').value + ' дБ';
  }
  ['steps-n', 'steps-pitch', 'steps-vol'].forEach((id) => {
    if (saved.steps && saved.steps[id] != null) $(id).value = saved.steps[id];
    $(id).addEventListener('input', () => {
      saved.steps = saved.steps || {};
      saved.steps[id] = $(id).value;
      save();
      syncStepsUI();
    });
  });
  $('steps-same').addEventListener('click', () => runSteps(false));
  $('steps-var').addEventListener('click', () => runSteps(true));
  syncStepsUI();

  /* =====================================================================
     Lab 4. Adaptive music: your drum pattern + layers that follow "danger"
     ===================================================================== */
  const DEFAULT_PATTERN = [
    [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0], /* kick */
    [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0], /* snare */
    [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0]  /* hat */
  ];
  const music = Object.assign({ bpm: 104, danger: 30 }, saved.music);
  if (!Array.isArray(music.pat) || music.pat.length !== 3) music.pat = DEFAULT_PATTERN.map((r) => r.slice());

  const DRUM_NAMES = ['Бочка', 'Снейр', 'Хэт'];
  const grid = $('drum-grid');
  const cells = [[], [], []];
  DRUM_NAMES.forEach((name, r) => {
    const row = document.createElement('div');
    row.className = 'drum-row';
    const label = document.createElement('span');
    label.textContent = name;
    row.appendChild(label);
    for (let i = 0; i < 16; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cell' + (music.pat[r][i] ? ' on' : '');
      b.setAttribute('aria-label', name + ', шаг ' + (i + 1));
      b.setAttribute('aria-pressed', String(!!music.pat[r][i]));
      b.addEventListener('click', () => {
        music.pat[r][i] = music.pat[r][i] ? 0 : 1;
        b.classList.toggle('on', !!music.pat[r][i]);
        b.setAttribute('aria-pressed', String(!!music.pat[r][i]));
        musicChanged();
        if (!playing) { const a = audio(); if (a) { ensureMusic(a); [kick, snare, hat][r](a, a.currentTime + 0.01); } }
      });
      cells[r].push(b);
      row.appendChild(b);
    }
    grid.appendChild(row);
  });

  let bus = null, busFilter = null, layerGain = null;
  function ensureMusic(a) {
    if (bus) return;
    bus = a.createGain();
    bus.gain.value = 0.85;
    busFilter = a.createBiquadFilter();
    busFilter.type = 'lowpass';
    busFilter.frequency.value = 20000;
    bus.connect(busFilter);
    busFilter.connect(master);
    layerGain = {};
    for (const name of ['beat', 'bass', 'arp', 'alarm']) {
      layerGain[name] = a.createGain();
      layerGain[name].gain.value = name === 'beat' ? 1 : 0;
      layerGain[name].connect(bus);
    }
  }

  function kick(a, t) {
    const osc = a.createOscillator();
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.11);
    const g = a.createGain();
    envelope(g, t, 0.95, 0.002, 0.16);
    osc.connect(g);
    g.connect(layerGain.beat);
    osc.start(t);
    osc.stop(t + 0.25);
  }
  function snare(a, t) {
    const n = noise(1);
    const hp = a.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1200;
    const g = a.createGain();
    envelope(g, t, 0.5, 0.001, 0.14);
    n.connect(hp);
    hp.connect(g);
    g.connect(layerGain.beat);
    n.start(t);
    n.stop(t + 0.2);
    const osc = a.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 185;
    const og = a.createGain();
    envelope(og, t, 0.35, 0.001, 0.08);
    osc.connect(og);
    og.connect(layerGain.beat);
    osc.start(t);
    osc.stop(t + 0.12);
  }
  function hat(a, t) {
    const n = noise(1);
    const hp = a.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const g = a.createGain();
    envelope(g, t, 0.22, 0.001, 0.04);
    n.connect(hp);
    hp.connect(g);
    g.connect(layerGain.beat);
    n.start(t);
    n.stop(t + 0.08);
  }
  function tone(a, t, type, freq, peak, decay, dest, cutoff) {
    const osc = a.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = a.createGain();
    envelope(g, t, peak, 0.005, decay);
    if (cutoff) {
      const lp = a.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = cutoff;
      osc.connect(lp);
      lp.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(dest);
    osc.start(t);
    osc.stop(t + decay + 0.05);
  }

  /* Two bars: A minor, then F major. */
  const BASS = [
    { 0: 110, 3: 110, 6: 130.81, 8: 110, 11: 98, 14: 82.41 },
    { 0: 87.31, 3: 87.31, 6: 110, 8: 87.31, 11: 98, 14: 98 }
  ];
  const CHORD = [[440, 523.25, 659.25, 880], [349.23, 440, 523.25, 698.46]];
  const ARP_SHAPE = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 1, 2, 1];
  const ALARM = [1318.5, 1396.9];

  function scheduleStep(a, step, t) {
    const bar = Math.floor(step / 16);
    const i = step % 16;
    if (music.pat[0][i]) kick(a, t);
    if (music.pat[1][i]) snare(a, t);
    if (music.pat[2][i]) hat(a, t);
    if (BASS[bar][i]) tone(a, t, 'sawtooth', BASS[bar][i], 0.32, 0.24, layerGain.bass, 480);
    tone(a, t, 'triangle', CHORD[bar][ARP_SHAPE[i]], 0.13, 0.11, layerGain.arp);
    if (i % 4 === 2) tone(a, t, 'square', ALARM[bar], 0.06, 0.09, layerGain.alarm);
  }

  let playing = false, schedulerId = 0, nextTime = 0, nextStep = 0, uiTimers = [];

  function tick() {
    const a = ctx;
    while (nextTime < a.currentTime + 0.12) {
      scheduleStep(a, nextStep, nextTime);
      const col = nextStep % 16;
      uiTimers.push(setTimeout(() => showColumn(col), Math.max(0, (nextTime - a.currentTime) * 1000)));
      nextTime += 60 / music.bpm / 4;
      nextStep = (nextStep + 1) % 32;
    }
    if (uiTimers.length > 64) uiTimers = uiTimers.slice(-32);
  }

  function showColumn(col) {
    for (const row of cells) row.forEach((c, i) => c.classList.toggle('now', playing && i === col));
  }

  function startMusic() {
    const a = audio();
    if (!a) return;
    ensureMusic(a);
    playing = true;
    nextTime = a.currentTime + 0.06;
    nextStep = 0;
    applyLayers(0.01);
    schedulerId = setInterval(tick, 25);
    tick();
    $('music-play').textContent = 'Стоп';
    $('music-play').setAttribute('aria-pressed', 'true');
  }

  function stopMusic() {
    if (!playing) return;
    playing = false;
    clearInterval(schedulerId);
    uiTimers.forEach(clearTimeout);
    uiTimers = [];
    showColumn(-1);
    $('music-play').textContent = 'Играть';
    $('music-play').setAttribute('aria-pressed', 'false');
  }

  const LAYER_FROM = { beat: 0, bass: 25, arp: 50, alarm: 75 };
  function applyLayers(timeConstant) {
    for (const name of Object.keys(LAYER_FROM)) {
      const on = music.danger >= LAYER_FROM[name];
      $('layer-' + name).classList.toggle('on', on);
      if (layerGain) layerGain[name].gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, timeConstant);
    }
  }

  let paused = false;
  function applyPause() {
    $('music-pause').setAttribute('aria-pressed', String(paused));
    if (!busFilter) return;
    busFilter.frequency.setTargetAtTime(paused ? 420 : 20000, ctx.currentTime, 0.08);
    bus.gain.setTargetAtTime(paused ? 0.6 : 0.85, ctx.currentTime, 0.08);
  }

  function musicChanged() {
    saved.music = { bpm: music.bpm, danger: music.danger, pat: music.pat };
    save();
    $('music-bpm-o').textContent = music.bpm + ' уд/мин';
    $('music-danger-o').textContent = music.danger + ' %';
  }

  $('music-bpm').value = music.bpm;
  $('music-danger').value = music.danger;
  $('music-bpm').addEventListener('input', (e) => { music.bpm = Number(e.target.value); musicChanged(); });
  $('music-danger').addEventListener('input', (e) => { music.danger = Number(e.target.value); musicChanged(); applyLayers(0.3); });
  $('music-play').addEventListener('click', () => (playing ? stopMusic() : startMusic()));
  $('music-pause').addEventListener('click', () => {
    paused = !paused;
    const a = audio();
    if (a) ensureMusic(a);
    applyPause();
  });
  $('music-clear').addEventListener('click', () => {
    music.pat = [0, 1, 2].map(() => new Array(16).fill(0));
    cells.forEach((row) => row.forEach((c) => { c.classList.remove('on'); c.setAttribute('aria-pressed', 'false'); }));
    musicChanged();
  });
  musicChanged();
  applyLayers(0.01);

  /* Leaving the "Карта" view stops the music. */
  window.addEventListener('hashchange', () => { if (mapHidden()) stopMusic(); });
})();
