/** One side of a one-to-one WebRTC call. Audio and video are both negotiated at the start, so a camera can be turned on later. */
const env = import.meta.env;
const turnUrls = (env.VITE_TURN_URLS ?? '').split(',').map(u => u.trim()).filter(Boolean);

const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  ...(turnUrls.length ? [{ urls: turnUrls, username: env.VITE_TURN_USERNAME, credential: env.VITE_TURN_CREDENTIAL }] : []),
];

export const callsSupported = () => typeof RTCPeerConnection !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

const cameraOf = (facing: 'user' | 'environment'): MediaTrackConstraints => ({ facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } });

export async function openMicrophone(): Promise<MediaStreamTrack> {
  const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  return s.getAudioTracks()[0];
}

export async function openCamera(facing: 'user' | 'environment'): Promise<MediaStreamTrack> {
  const s = await navigator.mediaDevices.getUserMedia({ video: cameraOf(facing) });
  return s.getVideoTracks()[0];
}

export class Peer {
  readonly pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  readonly remote = new MediaStream();
  private video: RTCRtpSender | null = null;
  private seen = new Set<string>();
  private waiting: string[] = [];

  /** Carries no data. It closes at once when the other side leaves, even if their app was shut mid-call. */
  private presence = this.pc.createDataChannel('presence', { negotiated: true, id: 0 });

  constructor(onCandidate: (candidate: string) => void, onState: (state: RTCPeerConnectionState) => void, onLeft: () => void) {
    this.presence.onclose = onLeft;
    this.pc.onicecandidate = e => { if (e.candidate) onCandidate(JSON.stringify(e.candidate.toJSON())); };
    this.pc.onconnectionstatechange = () => onState(this.pc.connectionState);
    this.pc.ontrack = e => { this.remote.addTrack(e.track); };
  }

  async offer(mic: MediaStreamTrack, camera: MediaStreamTrack | null): Promise<string> {
    this.pc.addTransceiver(mic, { direction: 'sendrecv' });
    this.video = this.pc.addTransceiver(camera ?? 'video', { direction: 'sendrecv' }).sender;
    await this.pc.setLocalDescription(await this.pc.createOffer());
    return JSON.stringify(this.pc.localDescription);
  }

  async answer(offer: string, mic: MediaStreamTrack, camera: MediaStreamTrack | null): Promise<string> {
    await this.pc.setRemoteDescription(JSON.parse(offer));
    for (const t of this.pc.getTransceivers()) {
      t.direction = 'sendrecv';
      const isVideo = t.receiver.track.kind === 'video';
      if (isVideo) this.video = t.sender;
      await t.sender.replaceTrack(isVideo ? camera : mic);
    }
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await this.flush();
    return JSON.stringify(this.pc.localDescription);
  }

  async accept(answer: string): Promise<void> {
    if (this.pc.signalingState !== 'have-local-offer') return;
    await this.pc.setRemoteDescription(JSON.parse(answer));
    await this.flush();
  }

  /** Every candidate the other side has published so far; repeats are ignored. */
  async addCandidates(list: string[]): Promise<void> {
    list.filter(c => !this.seen.has(c)).forEach(c => { this.seen.add(c); this.waiting.push(c); });
    await this.flush();
  }

  private async flush(): Promise<void> {
    if (!this.pc.remoteDescription) return;
    for (const c of this.waiting.splice(0)) await this.pc.addIceCandidate(JSON.parse(c)).catch(() => { /* another route will do */ });
  }

  async sendVideo(track: MediaStreamTrack | null): Promise<void> {
    await this.video?.replaceTrack(track);
  }

  close(): void {
    this.presence.onclose = null;
    this.pc.onicecandidate = this.pc.onconnectionstatechange = this.pc.ontrack = null;
    this.pc.close();
  }
}
