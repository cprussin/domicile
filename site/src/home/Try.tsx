import { Chapter } from "./Chapter";
import { TrySteps } from "./TrySteps";

/** How to try it, on the plain page. The desk has a panel for it. */
export const Try = () => (
  <Chapter
    id="try"
    lede="Domicile, in a window on the desktop you have now."
    title="Try it tonight."
  >
    <TrySteps />
  </Chapter>
);
