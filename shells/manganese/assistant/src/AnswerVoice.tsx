import { Button } from "@domicile-desktop/sdk-component-library/Button";
import type { ReactNode } from "react";
import { AssistantNotice } from "./AssistantNotice";
import type { Assisting } from "./create-assisting";
import type { Voice } from "./state";
import { VoiceKind } from "./state";

type Props = { assisting: Assisting; voice: Voice };

/** What reading answers aloud needs, and how far it is. */
export const AnswerVoice = ({ assisting, voice }: Props): ReactNode => {
  switch (voice.kind) {
    case VoiceKind.Quiet:
    case VoiceKind.Speaking: {
      return undefined;
    }
    case VoiceKind.Offered: {
      return (
        <AssistantNotice
          action={
            <Button
              onClick={assisting.downloadVoice}
              size="sm"
              variant="outline"
            >
              Download
            </Button>
          }
        >
          To hear answers, download a voice once: {megabytes(voice.bytes)}. It
          speaks on this computer.
        </AssistantNotice>
      );
    }
    case VoiceKind.Downloading: {
      return (
        <AssistantNotice
          action={
            <Button
              onClick={assisting.stopVoiceDownload}
              size="sm"
              variant="outline"
            >
              Stop
            </Button>
          }
        >
          {voice.bytes === 0
            ? "Downloading the voice"
            : `Downloading the voice: ${megabytes(voice.held)} of ${megabytes(voice.bytes)}`}
        </AssistantNotice>
      );
    }
    case VoiceKind.NotDownloaded: {
      return (
        <AssistantNotice
          action={
            <Button
              onClick={assisting.downloadVoice}
              size="sm"
              variant="outline"
            >
              Try again
            </Button>
          }
        >
          Couldn’t download the voice. Check your connection.
        </AssistantNotice>
      );
    }
  }
};

const megabytes = (bytes: number): string =>
  `${String(Math.round(bytes / 1_000_000))} MB`;
