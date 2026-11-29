import type { Ggwave, Parameters } from "ggwave";
import { parseRoomCode } from "./roomCode";

const SCRIPT_PROCESSOR_BUFFER_SIZE = 1024;
// In tests on real phones, the listener always caught the code on the first play. The second play is a spare. Three plays were annoying, and a player who needs more can tap again.
const TRANSMISSION_REPEATS = 2;
const REPEAT_GAP_SECONDS = 0.3;
const VOLUME = 50;
// ggwave derives its tone frequencies from the operating sample rate, so every phone has to process the same rate or their tones land on different bins. The protocols are designed for 48000.
const OPERATING_SAMPLE_RATE = 48000;

// The Emscripten bundle is larger than the app and only matters when a player chooses sound. The dynamic import keeps it in its own chunk, and the shared promise makes every caller wait for the same load.
let ggwavePromise: Promise<Ggwave> | null = null;

function loadGgwave(): Promise<Ggwave> {
  if (ggwavePromise === null) {
    ggwavePromise = import("ggwave").then(async (module) => {
      const ggwave = await module.default();
      // ggwave logs every frame it analyses, which would bury the app's own messages while a player listens.
      ggwave.disableLog();
      return ggwave;
    });
  }
  return ggwavePromise;
}

export async function transmit(code: string): Promise<void> {
  // The context has to be created and resumed while the browser still sees the tap that started the sound, or iOS and Chrome leave it suspended. That means doing it before the module load below, not after.
  const context = new AudioContext({ sampleRate: OPERATING_SAMPLE_RATE });

  try {
    const resumed = context.resume();
    const [ggwave] = await Promise.all([loadGgwave(), resumed]);
    const buffer = encodeBuffer(ggwave, context, code);
    await playRepeatedly(context, buffer);
  } finally {
    await context.close();
  }
}

export function listen(
  onCode: (code: string) => void,
  onPermissionDenied: () => void,
  onStopped: () => void,
): () => void {
  // As with transmit, the context is created synchronously here so the tap that started listening also unlocks audio. The microphone permission prompt comes later.
  const context = new AudioContext({ sampleRate: OPERATING_SAMPLE_RATE });
  const resumed = context.resume();

  let stopped = false;
  let instance: number | null = null;
  let ggwave: Ggwave | null = null;
  let stream: MediaStream | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  const decoder = new TextDecoder();

  function stop(): void {
    if (stopped) {
      return;
    }
    stopped = true;
    processor?.disconnect();
    source?.disconnect();
    if (stream !== null) {
      stopStream(stream);
    }
    if (ggwave !== null && instance !== null) {
      ggwave.free(instance);
    }
    instance = null;
    void context.close();
  }

  void (async () => {
    try {
      // Asking for the microphone before the module loads makes the permission prompt appear on the tap itself instead of after the bundle has downloaded. The callback takes ownership of the stream as soon as it is granted, so a stop during the module load still releases the microphone.
      const microphone = navigator.mediaDevices
        .getUserMedia({
          audio: {
            // The decoder wants the room sound as it is. These filters reshape the tones and make a code harder to recover.
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        })
        .then((mediaStream) => {
          stream = mediaStream;
          if (stopped) {
            stopStream(mediaStream);
          }
          return mediaStream;
        });
      const [loaded, mediaStream] = await Promise.all([
        loadGgwave(),
        microphone,
        resumed,
      ]);
      if (stopped) {
        stopStream(mediaStream);
        return;
      }

      ggwave = loaded;
      instance = loaded.init(audioParameters(loaded, context.sampleRate));
      const receiverInstance = instance;
      source = context.createMediaStreamSource(mediaStream);
      processor = context.createScriptProcessor(
        SCRIPT_PROCESSOR_BUFFER_SIZE,
        1,
        1,
      );
      processor.onaudioprocess = (event) => {
        if (stopped) {
          return;
        }
        const input = event.inputBuffer.getChannelData(0);
        const result = loaded.decode(
          receiverInstance,
          new Uint8Array(input.buffer, input.byteOffset, input.byteLength),
        );
        if (result.length === 0) {
          return;
        }
        const code = parseRoomCode(decoder.decode(result));
        if (code === null) {
          return;
        }
        // Stop before handing the code over, so the field cannot receive a second copy from the rest of the same transmission.
        stop();
        onCode(code);
      };
      source.connect(processor);
      // A ScriptProcessorNode runs only while it reaches the destination. This one outputs silence, so connecting it does not play the microphone back into the room.
      processor.connect(context.destination);
    } catch (error) {
      const wasStopped = stopped;
      stop();
      if (isPermissionDenied(error)) {
        // A denial that arrives after the user stopped listening is the cancelled prompt, not a refusal to report.
        if (!wasStopped) {
          onPermissionDenied();
        }
        return;
      }
      if (!wasStopped) {
        onStopped();
      }
      throw error;
    }
  })();

  return stop;
}

function stopStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function isPermissionDenied(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === "NotAllowedError" || error.name === "SecurityError")
  );
}

// The three rates are kept equal so ggwave never resamples. The 48000 context keeps the tone bins identical on every phone.
function audioParameters(ggwave: Ggwave, sampleRate: number): Parameters {
  const parameters = ggwave.getDefaultParameters();
  parameters.sampleRate = sampleRate;
  parameters.sampleRateInp = sampleRate;
  parameters.sampleRateOut = sampleRate;
  parameters.samplesPerFrame = SCRIPT_PROCESSOR_BUFFER_SIZE;
  parameters.sampleFormatInp = ggwave.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;
  parameters.sampleFormatOut = ggwave.SampleFormat.GGWAVE_SAMPLE_FORMAT_F32;
  return parameters;
}

// encode returns a byte view over a buffer that the next encode call overwrites, so the samples have to be copied before playback. The view holds little-endian F32 samples, which is the format the instance was configured for.
function floatSamples(waveform: Int8Array): Float32Array<ArrayBuffer> {
  const samples = new Float32Array(
    waveform.byteLength / Float32Array.BYTES_PER_ELEMENT,
  );
  new Uint8Array(samples.buffer).set(waveform);
  return samples;
}

// Free the ggwave instance as soon as the waveform is in a Web Audio buffer. A suspended context must not keep one of ggwave's four instance slots occupied while the repeats play.
function encodeBuffer(
  ggwave: Ggwave,
  context: AudioContext,
  code: string,
): AudioBuffer {
  const instance = ggwave.init(audioParameters(ggwave, context.sampleRate));
  try {
    const waveform = ggwave.encode(
      instance,
      code,
      ggwave.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_FAST,
      VOLUME,
    );
    const buffer = context.createBuffer(
      1,
      waveform.byteLength / Float32Array.BYTES_PER_ELEMENT,
      context.sampleRate,
    );
    buffer.copyToChannel(floatSamples(waveform), 0);
    return buffer;
  } finally {
    ggwave.free(instance);
  }
}

async function playRepeatedly(
  context: AudioContext,
  buffer: AudioBuffer,
): Promise<void> {
  const firstStart = context.currentTime + 0.1;
  const repeatLength = buffer.duration + REPEAT_GAP_SECONDS;
  const sources: AudioBufferSourceNode[] = [];

  for (let repeat = 0; repeat < TRANSMISSION_REPEATS; repeat += 1) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start(firstStart + repeat * repeatLength);
    sources.push(source);
  }

  await new Promise<void>((resolve) => {
    sources[sources.length - 1].onended = () => resolve();
  });
}
