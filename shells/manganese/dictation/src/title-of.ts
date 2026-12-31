import type { DictationState } from "./state";
import { DictationStateKind, KeptBecause } from "./state";

/** What dictation is doing or has to say, in a few words. */
export const titleOf = (
  state: Exclude<DictationState, { kind: DictationStateKind.Idle }>,
): string => {
  switch (state.kind) {
    case DictationStateKind.Listening: {
      return "Listening";
    }
    case DictationStateKind.Writing: {
      return "Writing";
    }
    case DictationStateKind.Offered: {
      return "Set up dictation";
    }
    case DictationStateKind.OfferedTidying: {
      return "Clean up what you say";
    }
    case DictationStateKind.Downloading: {
      return "Setting up dictation";
    }
    case DictationStateKind.DownloadFailed: {
      return "The download stopped";
    }
    case DictationStateKind.Ready: {
      return "Ready";
    }
    case DictationStateKind.Failed: {
      return "Dictation couldn’t listen";
    }
    case DictationStateKind.Kept: {
      return notTyped(state.because);
    }
  }
};

const notTyped = (because: KeptBecause): string => {
  switch (because) {
    case KeptBecause.WindowChanged: {
      return "Not typed: you switched windows";
    }
    case KeptBecause.NoWindow: {
      return "Not typed: no window is open to type in";
    }
    case KeptBecause.CursorMoved: {
      return "Not typed: the cursor moved";
    }
    case KeptBecause.NotTyped: {
      return "Not typed: the window didn’t take it";
    }
  }
};
