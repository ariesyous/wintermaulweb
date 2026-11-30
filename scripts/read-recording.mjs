const sampleRate = 24000;

function downmix(data, channels) {
  const stride = channels * 2;
  if (!data.length || data.length % stride) throw Error('The recording ends inside a sample frame.');
  const mono = new Float32Array(data.length / stride);
  for (let i = 0; i < mono.length; i++) {
    const offset = i * stride;
    const left = data.readInt16LE(offset);
    mono[i] = channels === 2 ? (left + data.readInt16LE(offset + 2)) / 65536 : left / 32768;
  }
  return mono;
}

export function readWaveTake(wav) {
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE')
    throw Error('Expected a WAV recording from ElevenLabs.');
  let format, data;
  for (let offset = 12; offset + 8 <= wav.length;) {
    const id = wav.toString('ascii', offset, offset + 4);
    const start = offset + 8, size = wav.readUInt32LE(offset + 4);
    const end = id === 'data' && size === 0xffffffff ? wav.length : start + size;
    if (end > wav.length) throw Error('Truncated WAV chunk: ' + id);
    if (id === 'fmt ') format = wav.subarray(start, end);
    if (id === 'data') data = wav.subarray(start, end);
    offset = end + ((end - start) % 2);
  }
  if (!format || format.length < 16 || !data) throw Error('The WAV is missing its format or audio data.');
  const type = format.readUInt16LE(0), channels = format.readUInt16LE(2);
  const pcm = type === 1 || (type === 0xfffe && format.length >= 40
    && format.subarray(24, 40).toString('hex') === '0100000000001000800000aa00389b71');
  if (!pcm || ![1, 2].includes(channels) || format.readUInt32LE(4) !== sampleRate ||
      format.readUInt16LE(12) !== 2 * channels || format.readUInt16LE(14) !== 16)
    throw Error('Expected mono or stereo 16-bit PCM at 24 kHz.');
  return downmix(data, channels);
}

// Old dry takes lack a header. Their requested duration distinguishes mono
// from stereo, allowing for the generator's 40 ms duration increments.
export function readLegacyTake(raw, requestedSeconds) {
  const possible = [1, 2].filter(n => Math.abs(raw.length / (sampleRate * n * 2) - requestedSeconds) <= .045);
  if (possible.length !== 1) throw Error('Cannot determine the channel count of this headerless dry take.');
  return downmix(raw, possible[0]);
}
