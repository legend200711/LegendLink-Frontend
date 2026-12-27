/**
 * Voice message recording.
 *
 * Storage accepts MP4/AAC, WAV, MP3 and OGG audio but not WebM, and every phone has to be able to play the
 * result. So: record AAC in MP4 where the browser can; otherwise record whatever it supports and convert to
 * 16 kHz mono WAV on the device.
 */
export const MAX_VOICE_MS = 5 * 60_000;
export const PEAKS = 44;

export interface VoiceClip { file: File; durationMs: number; peaks: number[] }

export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

function pickType(): string | undefined {
  if (MediaRecorder.isTypeSupported('audio/mp4;codecs=mp4a.40.2')) return 'audio/mp4;codecs=mp4a.40.2';
  // Safari only knows MP4, and always records AAC in it.
  if (!MediaRecorder.isTypeSupported('audio/webm') && MediaRecorder.isTypeSupported('audio/mp4')) return 'audio/mp4';
  return undefined;
}

/** Loudness per slice, 0–100, scaled to the loudest slice. */
export function peaksOf(samples: Float32Array, slices = PEAKS): number[] {
  const size = Math.max(1, Math.floor(samples.length / slices));
  const raw = Array.from({ length: slices }, (_, i) => {
    let sum = 0;
    for (let j = i * size; j < (i + 1) * size && j < samples.length; j++) sum += samples[j] * samples[j];
    return Math.sqrt(sum / size);
  });
  const max = Math.max(...raw, 0.01);
  return raw.map(v => Math.round((v / max) * 100));
}

export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const ascii = (at: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
  ascii(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  ascii(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([view], { type: 'audio/wav' });
}

/** Decode to mono at 16 kHz. */
async function decode(blob: Blob): Promise<AudioBuffer> {
  const probe = new OfflineAudioContext(1, 1, 16_000);
  const source = await probe.decodeAudioData(await blob.arrayBuffer()); // resampled to 16 kHz
  if (source.numberOfChannels === 1) return source;
  const ctx = new OfflineAudioContext(1, source.length, 16_000);
  const node = ctx.createBufferSource();
  node.buffer = source;
  node.connect(ctx.destination);
  node.start();
  return ctx.startRendering();
}

export class VoiceRecorder {
  private chunks: Blob[] = [];
  private levels: number[] = [];
  private startedAt = 0;
  private pausedMs = 0;
  private pausedAt = 0;
  private constructor(private stream: MediaStream, private recorder: MediaRecorder, private ctx: AudioContext, private analyser: AnalyserNode, private aac: boolean) {}

  static async start(): Promise<VoiceRecorder> {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    try {
      const type = pickType();
      const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48_000 });
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const r = new VoiceRecorder(stream, recorder, ctx, analyser, !!type);
      recorder.ondataavailable = e => { if (e.data.size) r.chunks.push(e.data); };
      recorder.start(1000);
      r.startedAt = Date.now();
      return r;
    } catch (err) {
      stream.getTracks().forEach(t => t.stop());
      throw err;
    }
  }

  get elapsed(): number { return (this.pausedAt || Date.now()) - this.startedAt - this.pausedMs; }
  get paused(): boolean { return this.pausedAt > 0; }

  /** Current loudness, 0–1. */
  level(): number {
    const data = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(data);
    let sum = 0;
    data.forEach(v => { sum += ((v - 128) / 128) ** 2; });
    const level = Math.min(1, Math.sqrt(sum / data.length) * 4);
    if (!this.paused) this.levels.push(level);
    return level;
  }

  togglePause(): void {
    if (this.pausedAt) { this.pausedMs += Date.now() - this.pausedAt; this.pausedAt = 0; this.recorder.resume(); }
    else { this.pausedAt = Date.now(); this.recorder.pause(); }
  }

  private release() {
    this.stream.getTracks().forEach(t => t.stop());
    this.ctx.close().catch(() => {});
  }

  cancel(): void {
    this.recorder.ondataavailable = null;
    if (this.recorder.state !== 'inactive') this.recorder.stop();
    this.release();
  }

  async stop(): Promise<VoiceClip> {
    const elapsed = this.elapsed;
    if (this.recorder.state !== 'inactive') {
      await new Promise<void>(resolve => { this.recorder.onstop = () => resolve(); this.recorder.stop(); });
    }
    this.release();
    const blob = new Blob(this.chunks, { type: this.recorder.mimeType });
    if (!blob.size) throw new Error('Nothing was recorded. Check your microphone and try again.');
    if (this.aac) {
      const file = new File([blob], 'Voice message.m4a', { type: 'audio/mp4' });
      try {
        const audio = await decode(blob);
        return { file, durationMs: Math.round(audio.duration * 1000), peaks: peaksOf(audio.getChannelData(0)) };
      } catch {
        return { file, durationMs: Math.round(elapsed), peaks: peaksOf(Float32Array.from(this.levels)) };
      }
    }
    const audio = await decode(blob);
    const samples = audio.getChannelData(0);
    return {
      file: new File([encodeWav(samples, audio.sampleRate)], 'Voice message.wav', { type: 'audio/wav' }),
      durationMs: Math.round(audio.duration * 1000),
      peaks: peaksOf(samples),
    };
  }
}

export function microphoneError(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Microphone access is blocked. Allow it in your browser settings to record voice messages.';
  if (name === 'NotFoundError') return 'No microphone was found.';
  if (name === 'NotReadableError') return 'Another app is using your microphone.';
  return err instanceof Error && err.message ? err.message : 'Recording failed.';
}
