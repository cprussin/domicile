// Matching the scanner with a color card: scanning the card, lining it up,
// and making the profile that puts the scanner's colors right.

import { useRef, useState } from "react";

import type { Corners } from "./card-grid";
import { cutRecipe } from "./recipe";
import type { ScannedCard } from "./scan-job";
import type { CardMeasured, PageFile, ScannerService } from "./scanner-service";

export enum CardStepKind {
  /** Until the card is on the glass and its data file is chosen. */
  Lay,
  LineUp,
  Check,
}

type LinedUp = {
  /** The scan as it came, and a small copy to show. */
  raw: string;
  shown: PageFile;
  corners: Corners;
  /** Whether the card was found, rather than its corners guessed. */
  found: boolean;
};

export const CardStep = {
  Check: (card: LinedUp, measured: CardMeasured) => ({
    card,
    kind: CardStepKind.Check as const,
    measured,
  }),
  Lay: () => ({ kind: CardStepKind.Lay as const }),
  LineUp: (card: LinedUp) => ({ card, kind: CardStepKind.LineUp as const }),
};

export type CardStep = ReturnType<(typeof CardStep)[keyof typeof CardStep]>;

export type ColorCardState = {
  step: CardStep;
  /** Whether the scanner or its service is at work. */
  busy: boolean;
  /** The path of the card's data file. */
  data: string | undefined;
  chooseData: () => void;
  scan: () => void;
  setCorners: (corners: Corners) => void;
  measure: () => void;
  /** Goes back to the step before. */
  back: () => void;
  makeProfile: (name: string) => void;
  /** Forgets the card scanned. */
  leave: () => void;
};

type Options = {
  service: Pick<
    ScannerService,
    "develop" | "findCard" | "makeProfile" | "measureCard" | "remove"
  >;
  /** Scans the card, or `undefined` if stopped or it failed. */
  scanCard: () => Promise<ScannedCard | undefined>;
  chooseCardData: () => Promise<string | undefined>;
  onFailure: (error: unknown, doing: string, hint?: string) => void;
  /** Hears the path of the profile made. */
  onMade: (path: string) => void;
};

/** The most pixels a side the card is shown with. */
const LONGEST = 1400;

export const useColorCard = ({
  chooseCardData,
  onFailure,
  onMade,
  scanCard,
  service,
}: Options): ColorCardState => {
  const [step, setStep] = useState<CardStep>(CardStep.Lay);
  const [data, setData] = useState<string>();
  const [busy, setBusy] = useState(false);
  // Whether the user closed it, for a scan that ends after.
  const left = useRef(false);

  const work = (doing: string, job: () => Promise<void>): void => {
    setBusy(true);
    job()
      .catch((error: unknown) => {
        onFailure(error, doing);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const drop = (pages: readonly string[]) => {
    service.remove(pages).catch((error: unknown) => {
      // biome-ignore lint/suspicious/noConsole: the service deletes it days later
      console.error("cannot delete the scanned card", error);
    });
  };

  const forget = () => {
    if (step.kind !== CardStepKind.Lay) {
      drop([step.card.raw, step.card.shown.path]);
    }
    setStep(CardStep.Lay());
  };

  return {
    back: () => {
      if (step.kind === CardStepKind.Check) {
        setStep(CardStep.LineUp(step.card));
      } else {
        forget();
      }
    },
    busy,
    chooseData: () => {
      chooseCardData().then(
        (path) => {
          if (path !== undefined) {
            setData(path);
          }
        },
        (error: unknown) => {
          onFailure(error, "Can't choose the card's data file");
        },
      );
    },
    data,
    leave: () => {
      left.current = true;
      forget();
    },
    makeProfile: (name) => {
      if (step.kind === CardStepKind.Check && data !== undefined) {
        const { corners, raw } = step.card;
        work("Can't save the profile", async () => {
          onMade(await service.makeProfile({ corners, data, from: raw, name }));
          forget();
        });
      }
    },
    measure: () => {
      if (step.kind === CardStepKind.LineUp && data !== undefined) {
        const { card } = step;
        const { corners, raw } = card;
        work("Can't measure the card", async () => {
          setStep(
            CardStep.Check(
              card,
              await service.measureCard({ corners, data, from: raw }),
            ),
          );
        });
      }
    },
    scan: () => {
      if (data !== undefined) {
        left.current = false;
        work("Can't scan the card", async () => {
          const scanned = await scanCard();
          if (scanned !== undefined) {
            const { dpi, page } = scanned;
            const corners = await service.findCard(page.path, data);
            const { page: shown } = await service.develop(
              page.path,
              cutRecipe(dpi, false, {}),
              LONGEST,
            );
            if (left.current) {
              drop([page.path, shown.path]);
            } else {
              setStep(
                CardStep.LineUp({
                  corners: corners ?? GUESSED,
                  found: corners !== undefined,
                  raw: page.path,
                  shown,
                }),
              );
            }
          }
        });
      }
    },
    setCorners: (corners) => {
      if (step.kind === CardStepKind.LineUp) {
        setStep(CardStep.LineUp({ ...step.card, corners }));
      }
    },
    step,
  };
};

/** Where the corners start when the card is not found. */
const GUESSED: Corners = [
  { x: 0.15, y: 0.15 },
  { x: 0.85, y: 0.15 },
  { x: 0.85, y: 0.5 },
  { x: 0.15, y: 0.5 },
];
