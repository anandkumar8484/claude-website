// Tiny WebAudio sounds: no audio files to ship.
let ctx: AudioContext | null = null;
function ac() {
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq: number, start: number, dur: number, gain = 0.08) {
  const c = ac();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, c.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, c.currentTime + start + 0.02);
  g.gain.linearRampToValueAtTime(0, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.05);
}

export function chime() {
  tone(880, 0, 0.12);
  tone(1320, 0.14, 0.18);
}

export function alertSound() {
  for (let i = 0; i < 3; i++) {
    tone(988, i * 0.32, 0.12, 0.12);
    tone(1319, i * 0.32 + 0.13, 0.14, 0.12);
  }
}

export function startRing(kind: 'incoming' | 'outgoing') {
  const play = () => {
    if (kind === 'incoming') {
      tone(740, 0, 0.35, 0.1);
      tone(988, 0.4, 0.35, 0.1);
    } else {
      tone(440, 0, 0.8, 0.05);
    }
  };
  play();
  const t = setInterval(play, kind === 'incoming' ? 1600 : 3000);
  return () => clearInterval(t);
}
