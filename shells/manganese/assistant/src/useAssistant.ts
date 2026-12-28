import {
  downloadModel,
  Hearing,
  Model,
  readAloud,
  recordSpeech,
} from "@domicile-desktop/manganese-dictation/programs";
import { assistant } from "@domicile-desktop/sdk/assistant";
import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { logger } from "@domicile-desktop/sdk/logger";
import { CapturingKind } from "@domicile-desktop/sdk/portal";
import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { AssistantSettings, Assisting } from "./create-assisting";
import { createAssisting } from "./create-assisting";
import { ListensUntil } from "./state";
import { storedNarrowing, storeNarrowing } from "./stored-narrowing";

const log = logger("assistant");

/** What the assistant calls itself on the desk. */
const NAME = "Assistant";

type Options = AssistantSettings & {
  /** Whether the desk is locked, which ends talking and puts it away. */
  locked: boolean;
  downloadSpeech: () => void;
  openPage: (url: string) => void;
  openSettings: () => void;
};

/** The desk's assistant, and whether it has the keyboard. */
export const useAssistant = (
  domicile: Domicile,
  {
    downloadSpeech,
    liveVoice,
    locked,
    model,
    openPage,
    openSettings,
    programs,
    sharesWindow,
    speaks,
  }: Options,
): { assisting: Assisting; typing: boolean } => {
  const [assisting] = useState(() =>
    createAssisting({
      after: (ms, run) => {
        const waiting = setTimeout(() => {
          run();
        }, ms);
        return () => {
          clearTimeout(waiting);
        };
      },
      downloadSpeech,
      downloadVoice: (onProgress) =>
        downloadModel(domicile, Model.Voice, onProgress),
      narrowing: { get: storedNarrowing, set: storeNarrowing },
      newPass: () => crypto.randomUUID(),
      openPage,
      openSettings,
      read: (text, onReading) => readAloud(domicile, text, onReading),
      record: (onSpeech, until) =>
        recordSpeech(
          domicile,
          [],
          onSpeech,
          until === ListensUntil.Pause ? Hearing.UntilAPause : Hearing.Live,
        ),
      report: (why) => {
        log.error("failed", why);
      },
      service: assistant(domicile),
    }),
  );
  const typing = useSyncExternalStore(
    assisting.subscribe,
    () => assisting.state().typing,
  );

  // Before the paint, so an ask right after a change goes by it.
  useLayoutEffect(() => {
    assisting.allow({ liveVoice, model, programs, sharesWindow, speaks });
  }, [assisting, liveVoice, model, programs, sharesWindow, speaks]);

  useEffect(() => {
    if (locked) {
      assisting.leave();
    }
  }, [assisting, locked]);

  // What the user lets it reach, now and whenever they set it.
  useEffect(() => {
    const look = () => {
      for (const session of domicile.portals.capturing ?? []) {
        if (session.kind === CapturingKind.Agent && session.agent === NAME) {
          assisting.onTheDesk(session.reach.kind === "windows");
        }
      }
    };
    look();
    return domicile.portals.on("change", look);
  }, [assisting, domicile]);

  useEffect(() => assisting.end, [assisting]);

  return { assisting, typing };
};
