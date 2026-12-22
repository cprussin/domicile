import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { RowGroup } from "@domicile-desktop/sdk-component-library/RowGroup";

import type { SitePrivacy, SitePrivacyChange } from "./host";
import { SettingRow } from "./SettingRow";

type Props = {
  /** Shows a part again. */
  onSet: (change: SitePrivacyChange) => void;
  /** The profile shown. */
  profile: string;
  /** Every profile's sites, or nothing while they're listed. */
  sites: SitePrivacy[] | undefined;
};

/**
 * What the user hid on each site in `profile` from a browser window, with a
 * way to show each again. `SitesChangedCard`, beside it, says when the sites
 * couldn't be listed.
 */
export const HiddenPartsCard = ({ onSet, profile, sites }: Props) => {
  const parts = (sites ?? [])
    .filter((site) => site.profile === profile)
    .toSorted((a, b) => a.site.localeCompare(b.site))
    .flatMap(({ hidden, site }) => hidden.map((part) => ({ ...part, site })));
  return parts.length === 0 ? undefined : (
    <RowGroup title="Parts you hid">
      {parts.map(({ name, selector, site }) => (
        <SettingRow hint={site} key={`${site} ${selector}`} title={name}>
          <Button
            label={`Show ${name} again on ${site}`}
            onClick={() => {
              onSet({ profile, show: [selector], site });
            }}
            size="sm"
            variant="ghost"
          >
            Show again
          </Button>
        </SettingRow>
      ))}
    </RowGroup>
  );
};
