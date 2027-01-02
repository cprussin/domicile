// The site's performance claims, each made only when the night clearly
// shows it (see `clearWin`).

import type { Desktop, Measure } from "./compare";
import { breaksEven, clearWin, lightestOther, timesBetter } from "./compare";
import { DESKTOPS } from "./format";
import type { Night } from "./night";

/** The other desktops `measure` has numbers for, by name: "Sway, GNOME". */
const rivalsOf = (measure: Measure, last: "and" | "or"): string => {
  const names = (["sway", "hyprland", "gnome", "plasma"] as const)
    .filter((id) => measure.values[id] !== undefined)
    .map((id) => DESKTOPS.find((desktop) => desktop.id === id)?.name ?? id);
  return `${names.slice(0, -1).join(", ")} ${last} ${names.at(-1)}`;
};

/** How much faster a browser opens on Domicile, if clearly and at least 1.1× faster. */
export const browserClaim = (measure: Measure): string | undefined => {
  const factor = clearWin(measure);
  return factor === undefined || factor < 1.1
    ? undefined
    : // Mostly because the engine is already running (the summary calls this
      // measure by design), so the claim says so.
      `Your browser opens ${timesBetter(factor)} faster than on ${rivalsOf(measure, "or")}. No wonder: it was already running. It's the desktop.`;
};

/** How much less memory Domicile uses, if clearly less. */
export const memoryClaim = (measure: Measure): string | undefined => {
  const factor = clearWin(measure);
  return factor === undefined
    ? undefined
    : `${Math.floor((1 - 1 / factor) * 100).toString()}% less memory than the lightest of ${rivalsOf(measure, "and")}, with the same apps open.`;
};

/** How the memory Domicile saves grows as apps open, against one desktop. */
export type MemoryTrend = {
  readonly claim: string;
  /** What the steps show, in words. */
  readonly summary: string;
  /** The lightest other desktop, by name. */
  readonly rival: string;
  /** From nothing open to every app open. */
  readonly steps: readonly MemoryStep[];
};

export type MemoryStep = {
  readonly label: string;
  /** Domicile's memory and the rival's, in MiB. */
  readonly own: number;
  readonly other: number;
  /** How much more memory Domicile uses than the rival; less is negative. */
  readonly percent: number;
};

/**
 * How the memory Domicile saves grows with each Electron app, when the night
 * shows it: even with the lightest other desktop once the browser is open,
 * then clearly ahead with Slack, and further ahead with the editor too.
 */
export const memoryTrend = ({
  measures: { busyMemory, restMemory },
  memoryOnTheWay,
}: Night): MemoryTrend | undefined => {
  if (memoryOnTheWay === undefined) {
    return undefined;
  }
  const { browser, browserAndSlack } = memoryOnTheWay;
  const lightest = lightestOther(busyMemory);
  const sameLightest = [browser, browserAndSlack].every(
    (measure) => lightestOther(measure) === lightest,
  );
  const withSlack = savedPercent(browserAndSlack);
  const withEditor = savedPercent(busyMemory);
  if (
    !sameLightest ||
    !breaksEven(browser, lightest) ||
    withSlack === undefined ||
    withEditor === undefined ||
    withEditor <= withSlack
  ) {
    return undefined;
  }
  const rest = memoryStep("Nothing open", restMemory, lightest);
  if (rest === undefined) {
    return undefined;
  }
  const rival = DESKTOPS.find(({ id }) => id === lightest)?.name ?? lightest;
  return {
    claim:
      "The more Electron apps you open, the more memory you save. They all share the engine your desktop already runs.",
    rival,
    steps: [
      rest,
      memoryStep("Browser", browser, lightest),
      memoryStep("Browser and Slack", browserAndSlack, lightest),
      memoryStep("Browser, Slack and VSCodium", busyMemory, lightest),
    ].filter((step) => step !== undefined),
    summary: `${rest.percent > 0 ? `With nothing open, ${rival} is lighter. ` : ""}Open a browser and it's about even. Every Electron app after that puts Domicile further ahead.`,
  };
};

const memoryStep = (
  label: string,
  { values }: Measure,
  rival: Exclude<Desktop, "domicile">,
): MemoryStep | undefined => {
  const other = values[rival]?.median;
  const own = values.domicile.median;
  return other === undefined
    ? undefined
    : {
        label,
        other,
        own,
        // A saving rounds down, as the claims do.
        percent:
          own < other
            ? -Math.floor((1 - own / other) * 100)
            : Math.round((own / other - 1) * 100),
      };
};

/** How much less memory Domicile uses than every other desktop, if clearly. */
const savedPercent = (measure: Measure): number | undefined => {
  const factor = clearWin(measure);
  return factor === undefined ? undefined : Math.floor((1 - 1 / factor) * 100);
};
