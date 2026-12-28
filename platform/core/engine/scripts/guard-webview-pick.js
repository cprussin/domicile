// The shell guard-webview-pick.sh runs: one browser window, whose element
// finds, picks and outlines the button of its page.
//
// Logs to the console, which the engine writes to its log:
//
//   GUARD shell-loaded               the module ran
//   GUARD at tag=… role=… name=… box=… ancestors=…
//                                    elementAt() over the button
//   GUARD unique n=… of=…            how many of its selectors the page
//                                    matches once, and how many there are
//   GUARD same=…                     elementFor() found the same element
//   GUARD outside=…                  elementAt() off the page: null
//   GUARD frame=…                    elementAt() over the page's frame
//   GUARD ready                      picking, or not with `?pick=0`
//   GUARD hover tag=…                `domicile-pick-hover`
//   GUARD picked same=…              `domicile-pick`, on the same element
//   GUARD outlined top=… matches=… total=…
//                                    each `domicile-outlines` for the button
//   GUARD stopped                    no longer picking
//   GUARD document same-address=…    each `domicile-document-change` after
//                                    `ready`
//   GUARD failed why=…               a call rejected or threw

import { showPage } from "./guard-webview-count-matches.js";

const BUTTON = { x: 90, y: 65 };
const FRAME = { x: 350, y: 65 };

export const HostShell = () => {
  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const parameters = new URLSearchParams(location.search);
  const src = parameters.get("src");
  if (src === null) {
    throw new Error("guard-webview-pick: ?src= is required");
  } else {
    const view = showPage(src);
    // `inset` does not size a <webview>, which is 300 by 150 without this.
    view.style.inlineSize = "100%";
    view.style.blockSize = "100%";

    const wait = (milliseconds) =>
      new Promise((resolve) => {
        setTimeout(resolve, milliseconds);
      });

    // The page is laid out a while after it stops loading, so this asks until
    // the button is there.
    const buttonAt = async (tries) => {
      const found =
        view.loading || view.url !== src
          ? null
          : await view.elementAt(BUTTON.x, BUTTON.y);
      if (found?.tag === "button" || tries === 0) {
        return found;
      } else {
        await wait(250);
        return buttonAt(tries - 1);
      }
    };

    const matchedOnce = async (selectors) => {
      const counts = await Promise.all(
        selectors.map((selector) => view.countMatches(selector)),
      );
      return counts.filter((count) => count === 1).length;
    };

    const run = async () => {
      const found = await buttonAt(240);
      if (found === null) {
        say("failed why=no-element");
      } else {
        const { ref, tag, role, name, box, ancestors, selectors } = found;
        say(
          `at tag=${tag} role=${role} name=${name} box=${[box.x, box.y, box.width, box.height].join()} ancestors=${ancestors.map((each) => each.tag).join()}`,
        );
        say(`unique n=${await matchedOnce(selectors)} of=${selectors.length}`);
        const again = await view.elementFor(ref);
        say(`same=${again !== null && again.ref === ref}`);
        say(`outside=${await view.elementAt(-5, -5)}`);
        const framed = await view.elementAt(FRAME.x, FRAME.y);
        say(`frame=${framed === null ? "none" : framed.tag}`);
        listen(ref);
        if (parameters.get("pick") !== "0") {
          view.startPicking();
        }
        say("ready");
      }
    };

    const listen = (ref) => {
      view.addEventListener("domicile-document-change", () => {
        say(`document same-address=${view.url === src}`);
      });
      view.addEventListener("domicile-pick-hover", () => {
        const hover = view.pickHover();
        say(`hover tag=${hover === null ? "none" : hover.tag}`);
      });
      view.addEventListener("domicile-pick", (event) => {
        say(`picked same=${event.element().ref === ref}`);
        view.outline([ref], "button");
        view.stopPicking();
        say("stopped");
      });
      // Heard once where the button is, then again once a click moves it.
      let clicked = false;
      view.addEventListener("domicile-outlines", () => {
        const { elements, matches, total } = view.outlines();
        const [outlined] = elements;
        say(
          `outlined top=${outlined === undefined ? "none" : outlined.box.y} matches=${matches.length} total=${total}`,
        );
        if (outlined !== undefined && !clicked) {
          clicked = true;
          view.clickMatch("button").catch(failed);
        }
      });
    };

    const failed = (error) => {
      say(`failed why=${error}`);
    };
    run().catch(failed);

    say("shell-loaded");
  }
};
