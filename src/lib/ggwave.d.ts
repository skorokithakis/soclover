// The ggwave package ships an Emscripten build without declarations. This covers the small surface the app uses; the rest of the module stays untyped rather than guessing at the generated bindings.
declare module "ggwave" {
  export interface SampleFormat {
    readonly value: number;
  }

  export interface ProtocolId {
    readonly value: number;
  }

  export interface Parameters {
    payloadLength: number;
    sampleRateInp: number;
    sampleRateOut: number;
    sampleRate: number;
    samplesPerFrame: number;
    soundMarkerThreshold: number;
    sampleFormatInp: SampleFormat;
    sampleFormatOut: SampleFormat;
    operatingMode: number;
  }

  export interface SampleFormats {
    GGWAVE_SAMPLE_FORMAT_UNDEFINED: SampleFormat;
    GGWAVE_SAMPLE_FORMAT_U8: SampleFormat;
    GGWAVE_SAMPLE_FORMAT_I8: SampleFormat;
    GGWAVE_SAMPLE_FORMAT_U16: SampleFormat;
    GGWAVE_SAMPLE_FORMAT_I16: SampleFormat;
    GGWAVE_SAMPLE_FORMAT_F32: SampleFormat;
  }

  export interface ProtocolIds {
    GGWAVE_PROTOCOL_AUDIBLE_NORMAL: ProtocolId;
    GGWAVE_PROTOCOL_AUDIBLE_FAST: ProtocolId;
    GGWAVE_PROTOCOL_AUDIBLE_FASTEST: ProtocolId;
    GGWAVE_PROTOCOL_ULTRASOUND_NORMAL: ProtocolId;
    GGWAVE_PROTOCOL_ULTRASOUND_FAST: ProtocolId;
    GGWAVE_PROTOCOL_ULTRASOUND_FASTEST: ProtocolId;
    GGWAVE_PROTOCOL_DT_NORMAL: ProtocolId;
    GGWAVE_PROTOCOL_DT_FAST: ProtocolId;
    GGWAVE_PROTOCOL_DT_FASTEST: ProtocolId;
    GGWAVE_PROTOCOL_CUSTOM_0: ProtocolId;
    GGWAVE_PROTOCOL_CUSTOM_1: ProtocolId;
    GGWAVE_PROTOCOL_CUSTOM_2: ProtocolId;
    GGWAVE_PROTOCOL_CUSTOM_3: ProtocolId;
    GGWAVE_PROTOCOL_CUSTOM_4: ProtocolId;
    GGWAVE_PROTOCOL_CUSTOM_5: ProtocolId;
    GGWAVE_PROTOCOL_CUSTOM_6: ProtocolId;
    GGWAVE_PROTOCOL_CUSTOM_7: ProtocolId;
    GGWAVE_PROTOCOL_CUSTOM_8: ProtocolId;
    GGWAVE_PROTOCOL_CUSTOM_9: ProtocolId;
  }

  export interface Ggwave {
    SampleFormat: SampleFormats;
    ProtocolId: ProtocolIds;
    GGWAVE_OPERATING_MODE_RX: number;
    GGWAVE_OPERATING_MODE_TX: number;
    GGWAVE_OPERATING_MODE_RX_AND_TX: number;
    GGWAVE_OPERATING_MODE_TX_ONLY_TONES: number;
    GGWAVE_OPERATING_MODE_USE_DSS: number;
    getDefaultParameters(): Parameters;
    init(parameters: Parameters): number;
    free(instance: number): void;
    encode(
      instance: number,
      data: string,
      protocolId: ProtocolId,
      volume: number,
    ): Int8Array;
    decode(instance: number, data: Uint8Array): Int8Array;
    disableLog(): void;
    enableLog(): void;
    rxToggleProtocol(protocolId: ProtocolId, state: number): void;
    txToggleProtocol(protocolId: ProtocolId, state: number): void;
  }

  export type GgwaveFactory = () => Promise<Ggwave>;

  const ggwave_factory: GgwaveFactory;
  export default ggwave_factory;
  export { ggwave_factory };
}
