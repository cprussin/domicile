// What the app asks before it changes files.

export enum QuestionKind {
  /** What to do with files whose names are taken where they go. */
  Clash,
  /** Whether to delete files forever. */
  Delete,
}

export enum ClashAnswer {
  Skip,
  KeepBoth,
  Replace,
}

export const Question = {
  Clash: (
    names: readonly string[],
    folder: string,
    answer: (answer: ClashAnswer) => void,
  ) => ({ answer, folder, kind: QuestionKind.Clash as const, names }),
  /** `noTrash` when they can't go in the trash instead. */
  Delete: (
    names: readonly string[],
    noTrash: boolean,
    answer: (sure: boolean) => void,
  ) => ({ answer, kind: QuestionKind.Delete as const, names, noTrash }),
};

export type Question = ReturnType<(typeof Question)[keyof typeof Question]>;
