/**
 * WAV files: wrapping ElevenLabs' raw PCM in a WAV header, and reading a WAV's format and length.
 * Every clip this builder saves is 48 kHz, mono, 16-bit PCM.
 */
import type { OutputFormat } from './manifest.ts';

export const SAMPLE_RATE = 48_000;
export const FINAL_FORMAT = { container: 'wav', sampleRate: SAMPLE_RATE, channels: 1, bitsPerSample: 16 } as const;

const PCM = 1;
const IEEE_FLOAT = 3;
const EXTENSIBLE = 0xfffe;

export interface WavInfo {
  /** 1 for integer PCM, 3 for float. */
  readonly audioFormat: number;
  readonly channels: number;
  readonly sampleRate: number;
  readonly bitsPerSample: number;
  readonly dataOffset: number;
  readonly dataBytes: number;
  /** Samples per channel. */
  readonly frames: number;
  readonly durationSeconds: number;
}

/** Wraps 16-bit little-endian PCM samples in a 44-byte WAV header. */
export function encodeWavPcm16(pcm: Buffer, sampleRate: number = SAMPLE_RATE, channels = 1): Buffer {
  const blockAlign = channels * 2;
  const dataBytes = pcm.length - (pcm.length % blockAlign);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(PCM, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * blockAlign, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataBytes, 40);
  return Buffer.concat([header, pcm.subarray(0, dataBytes)]);
}

/** Reads a WAV's format chunk and finds its data. Tolerates extra chunks and a data size larger than the file. */
export function parseWav(buf: Buffer): WavInfo {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('not a WAV file (no RIFF/WAVE header)');
  }
  let offset = 12;
  let fmt: { audioFormat: number; channels: number; sampleRate: number; blockAlign: number; bitsPerSample: number } | null = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      if (size < 16 || body + 16 > buf.length) throw new Error('WAV fmt chunk is too short');
      let audioFormat = buf.readUInt16LE(body);
      if (audioFormat === EXTENSIBLE && size >= 40 && body + 26 <= buf.length) audioFormat = buf.readUInt16LE(body + 24);
      fmt = {
        audioFormat,
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        blockAlign: buf.readUInt16LE(body + 12),
        bitsPerSample: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      if (fmt === null) throw new Error('WAV data chunk comes before its fmt chunk');
      if (fmt.blockAlign === 0 || fmt.sampleRate === 0) throw new Error('WAV fmt chunk has a zero block size or sample rate');
      const dataBytes = Math.min(size, buf.length - body);
      const frames = Math.floor(dataBytes / fmt.blockAlign);
      return {
        audioFormat: fmt.audioFormat,
        channels: fmt.channels,
        sampleRate: fmt.sampleRate,
        bitsPerSample: fmt.bitsPerSample,
        dataOffset: body,
        dataBytes,
        frames,
        durationSeconds: frames / fmt.sampleRate,
      };
    }
    offset = body + size + (size % 2);
  }
  throw new Error('WAV file has no data chunk');
}

export function describeWav(info: WavInfo): string {
  const kind = info.audioFormat === PCM ? 'PCM' : info.audioFormat === IEEE_FLOAT ? 'float' : `format ${info.audioFormat}`;
  return `${info.sampleRate} Hz, ${info.channels} channel${info.channels === 1 ? '' : 's'}, ${info.bitsPerSample}-bit ${kind}`;
}

export function isFinalFormat(info: WavInfo): boolean {
  return info.audioFormat === PCM && info.sampleRate === SAMPLE_RATE && info.channels === 1 && info.bitsPerSample === 16;
}

/** Turns the audio the API sent (raw PCM or WAV, both 48 kHz mono 16-bit) into a clean WAV file. */
export function wavFromApiAudio(audio: Buffer, format: OutputFormat): Buffer {
  if (format === 'pcm_48000') {
    if (audio.length >= 4 && audio.toString('ascii', 0, 4) === 'RIFF') return wavFromApiAudio(audio, 'wav_48000');
    return encodeWavPcm16(audio, SAMPLE_RATE, 1);
  }
  const info = parseWav(audio);
  if (!isFinalFormat(info)) throw new Error(`ElevenLabs sent ${describeWav(info)}; expected 48000 Hz, 1 channel, 16-bit PCM`);
  return encodeWavPcm16(audio.subarray(info.dataOffset, info.dataOffset + info.dataBytes), SAMPLE_RATE, 1);
}
