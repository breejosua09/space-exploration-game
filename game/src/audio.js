// audio.js — every sound is synthesised live with WebAudio: no audio files, no
// network. A tiny synth: thrust hum, scan ping, pickup chime, discovery fanfare,
// alarm and UI clicks. Created lazily on the first user gesture.

let ctx = null;
let thrustNodes = null;
let muted = false;

export function setMuted(m) { muted = m; if (m) stopThrust(); }

function ac() {
  if (muted) return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq, dur, type, gain, when = 0, slideTo = null) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + when;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export function sfxClick() { tone(660, 0.06, 'square', 0.05); }
export function sfxScan() { tone(1180, 0.35, 'sine', 0.1, 0, 1900); tone(1560, 0.3, 'sine', 0.06, 0.08); }
export function sfxPickup() { tone(880, 0.12, 'triangle', 0.12); tone(1320, 0.18, 'triangle', 0.1, 0.07); }
export function sfxDiscovery() {
  [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.11, i * 0.09));
}
export function sfxContract() {
  [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'sine', 0.1, i * 0.08));
}
export function sfxAlarm() { tone(220, 0.25, 'sawtooth', 0.08, 0, 160); }
export function sfxDamage() { tone(140, 0.3, 'sawtooth', 0.14, 0, 60); tone(90, 0.25, 'square', 0.08, 0.05); }
export function sfxDock() { tone(440, 0.15, 'sine', 0.1); tone(587, 0.2, 'sine', 0.1, 0.1); }

/** Looping thrust hum while the engines burn; call with false to stop. */
export function sfxThrust(on) {
  const c = ac();
  if (!c) return;
  if (on && !thrustNodes) {
    const osc = c.createOscillator();
    const g = c.createGain();
    const filt = c.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.value = 62;
    filt.type = 'lowpass';
    filt.frequency.value = 320;
    g.gain.value = 0.0;
    g.gain.linearRampToValueAtTime(0.05, c.currentTime + 0.15);
    osc.connect(filt).connect(g).connect(c.destination);
    osc.start();
    thrustNodes = { osc, g };
  } else if (!on && thrustNodes) {
    stopThrust();
  }
}
export function stopThrust() {
  if (!thrustNodes || !ctx) return;
  const { osc, g } = thrustNodes;
  thrustNodes = null;
  try {
    g.gain.linearRampToValueAtTime(0.0, ctx.currentTime + 0.12);
    osc.stop(ctx.currentTime + 0.15);
  } catch { /* already stopped */ }
}
