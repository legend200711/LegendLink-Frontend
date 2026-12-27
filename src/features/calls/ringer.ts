/** Ringing and ringback tones, made in the browser. Browsers may keep them silent until the page was tapped once. */
export function startRinging(incoming: boolean): () => void {
  let ctx: AudioContext | null = null;
  try { ctx = new AudioContext(); } catch { /* no sound */ }
  const tone = (at: number, freq: number, length: number, volume: number) => {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, ctx.currentTime + at);
    gain.gain.linearRampToValueAtTime(volume, ctx.currentTime + at + 0.03);
    gain.gain.setValueAtTime(volume, ctx.currentTime + at + length - 0.05);
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + at + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(ctx.currentTime + at);
    osc.stop(ctx.currentTime + at + length);
  };
  const ring = () => {
    if (ctx?.state === 'suspended') ctx.resume().catch(() => {});
    if (ctx?.state !== 'running') { if (incoming) navigator.vibrate?.([400, 200, 400]); return; }
    if (incoming) {
      [0, 0.22, 0.44, 0.9, 1.12, 1.34].forEach((t, i) => tone(t, [659, 784, 988][i % 3], 0.2, 0.14));
      navigator.vibrate?.([400, 200, 400]);
    } else tone(0, 425, 1, 0.05);
  };
  ring();
  const timer = setInterval(ring, incoming ? 2600 : 3500);
  return () => { clearInterval(timer); if (incoming) navigator.vibrate?.(0); ctx?.close().catch(() => {}); };
}
