import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { Sharing as Casts } from "./Sharing";

/**
 * Shown while an application or a web page shares the desktop: who shares
 * what, and a button to stop each.
 */
export const Sharing = () => {
  const domicile = useDomicile();
  return <Casts domicile={domicile} />;
};
