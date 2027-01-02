import { Media } from "../media/Media";
import { Chapter } from "./Chapter";
import { ObnoxiousSite } from "./ObnoxiousSite";
import { Points } from "./Points";

/** What the engine keeps from websites before anything is installed. */
export const Privacy = ({ heading }: { heading?: "h1" | "h2" }) => (
  <Chapter
    heading={heading}
    id="privacy"
    lede="Domicile's engine blocks ads and trackers itself, with uBlock Origin's lists, in every browser window. There's no extension to install, and nothing to set up."
    title="Ads don't get a window."
  >
    <ObnoxiousSite />
    <Media
      alt="A site's protections, open from the shield in the address bar"
      name="release-privacy"
    />
    <Points
      points={[
        {
          body: "Ads and trackers never load, and the holes they'd leave on the page are closed up.",
          title: "Blocked, not hidden",
        },
        {
          body: "Cookie banners are hidden without accepting anything. Popups you didn't ask for don't open.",
          title: "No more “we value your privacy”",
        },
        {
          body: "Other sites' cookies are blocked, tracking is taken out of links, and your device's details are disguised.",
          title: "Harder to follow",
        },
        {
          body: "The shield in the address bar shows what was blocked, and turns it off for a site that breaks.",
          title: "One switch when it breaks",
        },
      ]}
    />
    <p>
      <a href="/docs/manganese/browser#privacy">Everything that's blocked</a>
    </p>
  </Chapter>
);
