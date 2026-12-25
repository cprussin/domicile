import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";

import { deskIdleInhibitor } from "./desk-idle-inhibitor";
import { IdleInhibitorToggle } from "./IdleInhibitorToggle";
import { useNamedHolders } from "./named-holders";
import { keepingAwake, useWakeLockedPages } from "./wake-locked-pages";

/**
 * A toggle that keeps the screens from blanking while it is on, and names
 * what else keeps them on.
 */
export const IdleInhibitor = () => {
  const domicile = useDomicile();
  const { holders } = useNamedHolders(domicile);
  const { apps, sites } = keepingAwake(holders, useWakeLockedPages());
  return (
    <IdleInhibitorToggle
      holders={[...apps, ...sites.map(({ site }) => site)]}
      inhibitor={deskIdleInhibitor(domicile)}
    />
  );
};
