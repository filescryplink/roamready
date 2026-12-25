/**
 * Caller voice-gender detection from Twilio Media Streams audio
 * (Lee 20/12/2026: the agent must recognise a male/female caller
 * voice itself and address them as anh/chị, never ask the caller).
 *
 * Method: median fundamental frequency (F0) of voiced frames.
 * Adult male voices centre ~85–155 Hz, adult female ~165–255 Hz.
 * Audio is analysed in memory frame by frame and never stored.
 * Ambiguous pitch (155–170 Hz) stays "unknown" and the agent uses
 * neutral "mình" instead of guessing.
 */

export type CallerGender = "male" | "female" | "unknown";

const SAMPLE_RATE = 8000; // Twilio Media Streams: mulaw 8 kHz mono
const FRAME = 160; // 20 ms
const MIN_LAG = Math.floor(SAMPLE_RATE / 300); // 300 Hz ceiling
const MAX_LAG = Math.ceil(SAMPLE_RATE / 70); // 70 Hz floor

/** Decode one G.711 mu-law byte to a linear sample (-1..1). */
export function mulawDecode(byte: number): number {
  const u = ~byte & 0xff;
  const sign = u & 0x80;
  const exponent = (u >> 4) & 0x07;
  const mantissa = u & 0x0f;
  let sample = ((mantissa << 3) + 0x84) << exponent;
  sample -= 0x84;
  return (sign ? -sample : sample) / 32768;
}

/** Encode a linear sample (-1..1) as G.711 mu-law (tests/fixtures). */
export function mulawEncode(sample: number): number {
  const BIAS = 0x84;
  const CLIP = 32635;
  let pcm = Math.max(-1, Math.min(1, sample)) * 32768;
  const sign = pcm < 0 ? 0x80 : 0;
  if (pcm < 0) pcm = -pcm;
  if (pcm > CLIP) pcm = CLIP;
  pcm += BIAS;
  let exponent = 7;
  for (let mask = 0x4000; (pcm & mask) === 0 && exponent > 0; mask >>= 1) {
    exponent--;
  }
  const mantissa = (pcm >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

/**
 * Pitch of one 20 ms frame via normalized autocorrelation.
 * Returns Hz, or null for silence / unvoiced / unclear frames.
 */
export function framePitch(samples: Float32Array): number | null {
  const n = samples.length;
  let energy = 0;
  for (let i = 0; i < n; i++) energy += samples[i] * samples[i];
  const rms = Math.sqrt(energy / n);
  if (rms < 0.02) return null; // silence / line noise

  const corrs: Array<{ lag: number; corr: number }> = [];
  let bestCorr = 0;
  for (let lag = MIN_LAG; lag <= MAX_LAG && lag < n; lag++) {
    let corr = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i + lag < n; i++) {
      corr += samples[i] * samples[i + lag];
      normA += samples[i] * samples[i];
      normB += samples[i + lag] * samples[i + lag];
    }
    const denom = Math.sqrt(normA * normB);
    if (denom === 0) continue;
    const normalized = corr / denom;
    corrs.push({ lag, corr: normalized });
    if (normalized > bestCorr) bestCorr = normalized;
  }
  if (bestCorr < 0.55) return null;
  // Smallest lag near the best correlation wins: multiples of the
  // true period correlate just as well and would halve the pitch
  // (a 220 Hz female voice reading as 110 Hz male).
  const chosen = corrs.find((c) => c.corr >= bestCorr * 0.92);
  if (!chosen) return null;
  return SAMPLE_RATE / chosen.lag;
}

export class VoiceGenderDetector {
  private pitches: number[] = [];
  private leftover: number[] = [];

  /** Feed one Media Streams payload (base64 mu-law). */
  addBase64(payload: string): void {
    let binary: string;
    try {
      binary = atob(payload);
    } catch {
      return;
    }
    const bytes = [...this.leftover];
    for (let i = 0; i < binary.length; i++) bytes.push(binary.charCodeAt(i));
    let offset = 0;
    while (offset + FRAME <= bytes.length) {
      const samples = new Float32Array(FRAME);
      for (let i = 0; i < FRAME; i++) {
        samples[i] = mulawDecode(bytes[offset + i]);
      }
      const pitch = framePitch(samples);
      if (pitch !== null && pitch >= 70 && pitch <= 300) {
        this.pitches.push(pitch);
        if (this.pitches.length > 600) this.pitches.shift();
      }
      offset += FRAME;
    }
    this.leftover = bytes.slice(offset);
  }

  get voicedFrames(): number {
    return this.pitches.length;
  }

  medianPitch(): number | null {
    if (this.pitches.length === 0) return null;
    const sorted = [...this.pitches].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  }

  /** Needs ~0.3 s of voiced speech before deciding. */
  gender(): CallerGender {
    if (this.pitches.length < 15) return "unknown";
    const median = this.medianPitch();
    if (median === null) return "unknown";
    if (median < 155) return "male";
    if (median > 170) return "female";
    return "unknown";
  }

  /** Confident enough to stop streaming audio. */
  get decided(): boolean {
    return this.pitches.length >= 40 && this.gender() !== "unknown";
  }
}
