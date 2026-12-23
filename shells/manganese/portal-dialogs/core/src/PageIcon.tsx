import { GlobeIcon } from "@phosphor-icons/react/dist/ssr/Globe";
import { IconOr } from "./IconOr";

/** A browser window's page icon, or a globe without one that loads. */
export const PageIcon = ({ icon }: { icon: string | undefined }) => (
  <IconOr fallback={<GlobeIcon aria-hidden />} icon={icon} />
);
