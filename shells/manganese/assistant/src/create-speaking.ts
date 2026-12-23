// Reads the assistant's answers aloud, and offers what that needs.

import type {
  ModelDownload,
  Progress,
  Reading,
  ReadingAloud,
} from "@domicile-desktop/manganese-dictation/programs";
import { Voice, VoiceKind } from "./state";

export type SpeakingParts = {
  read: (text: string, onReading: (reading: Reading) => void) => ReadingAloud;
  /** Downloads the voice. */
  download: (onProgress: (progress: Progress) => void) => ModelDownload;
  onVoice: (voice: Voice) => void;
  /** Told once a text was read to its end, or could not be. */
  onSaid: () => void;
  /** Says why something failed. */
  report: (why: unknown) => void;
};

export type Speaking = {
  /** Reads `text` aloud. */
  say: (text: string) => void;
  /** Goes quiet, and forgets what it was to say. A download goes on. */
  hush: () => void;
  /** Forgets what it was to say once downloaded. The offer stays. */
  skip: () => void;
  /** Downloads the voice, then says what it was asked to. */
  download: () => void;
  stopDownload: () => void;
  /** Goes quiet, and ends a download. */
  end: () => void;
};

export const createSpeaking = ({
  download,
  onSaid,
  onVoice,
  read,
  report,
}: SpeakingParts): Speaking => {
  const at: {
    download: ModelDownload | undefined;
    /** Whether the download was offered, which is done once. */
    offered: boolean;
    reading: ReadingAloud | undefined;
    voice: Voice;
    /** What to say once the voice is here. */
    waiting: string | undefined;
  } = {
    download: undefined,
    offered: false,
    reading: undefined,
    voice: Voice.Quiet(),
    waiting: undefined,
  };

  const enter = (voice: Voice) => {
    at.voice = voice;
    onVoice(voice);
  };

  const say = (text: string) => {
    if (at.download === undefined) {
      const reading = read(text, (said) => {
        if (at.reading === reading) {
          hear(said, text);
        }
      });
      at.reading = reading;
      const over = () => {
        if (at.reading === reading) {
          at.reading = undefined;
          if (at.voice.kind === VoiceKind.Speaking) {
            enter(Voice.Quiet());
          }
          onSaid();
        }
      };
      reading.ended.then(over, (why: unknown) => {
        report(why);
        over();
      });
    } else {
      at.waiting = text;
      onSaid();
    }
  };

  const hear = (said: Reading, text: string) => {
    switch (said.kind) {
      case "speaking": {
        enter(Voice.Speaking());
        break;
      }
      case "not_downloaded": {
        if (!at.offered) {
          at.offered = true;
          at.waiting = text;
          enter(Voice.Offered(said.bytes));
        }
        break;
      }
    }
  };

  const hush = () => {
    at.reading?.stop();
    at.reading = undefined;
    at.waiting = undefined;
    if (at.download === undefined && at.voice.kind !== VoiceKind.Quiet) {
      enter(Voice.Quiet());
    }
  };

  const stopDownload = () => {
    at.download?.stop();
    at.download = undefined;
    hush();
  };

  return {
    download: () => {
      const downloading = download(({ bytes, held }) => {
        if (at.download === downloading) {
          enter(Voice.Downloading(held, bytes));
        }
      });
      at.download = downloading;
      enter(Voice.Downloading(0, 0));
      downloading.ended.then(
        () => {
          if (at.download === downloading) {
            const { waiting } = at;
            at.download = undefined;
            hush();
            if (waiting !== undefined) {
              say(waiting);
            }
          }
        },
        (why: unknown) => {
          report(why);
          if (at.download === downloading) {
            at.download = undefined;
            enter(Voice.NotDownloaded());
          }
        },
      );
    },
    end: stopDownload,
    hush,
    say,
    skip: () => {
      at.waiting = undefined;
    },
    stopDownload,
  };
};
