// What `System.loudness` meters, as the sound server names it.

export enum SoundSourceKind {
  Device,
  Stream,
}

export const SoundSource = {
  /** A source by its name: a microphone, or an output's monitor. */
  Device: (name: string) => ({ kind: SoundSourceKind.Device as const, name }),
  /** What an application plays, by its stream's index. */
  Stream: (index: number) => ({
    index,
    kind: SoundSourceKind.Stream as const,
  }),
};

export type SoundSource = ReturnType<
  (typeof SoundSource)[keyof typeof SoundSource]
>;
