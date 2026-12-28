// The shell module guard-extension-keyword.sh loads: draws the first browser
// window the desk lists, and types to an extension from its address bar.
//
// Console lines, which the engine writes to its log:
//
//   GUARD shell-loaded        this module ran
//   GUARD installed           the fixture is installed and listening
//   GUARD shown               the window's page loaded
//   GUARD keywords <json>     `extensionKeywords()`, without the ids
//   GUARD slow <json>         what the text the fixture never answers got, once
//                             there was newer text
//   GUARD suggested <json>    what the newer text got
//   GUARD nobody <json>       the control: what an extension that is not there
//                             suggests
//   GUARD done
//   GUARD failed <message>    a call failed that should not have
//
// The engine's document calls `HostShell` once the module loads.

// The fixture's name, from its manifest.
const FIXTURE = "Domicile keyword guard";

/** Types to the fixture, takes a suggestion, types again and leaves. */
const typeTo = async (view, say) => {
  const keywords = await view.extensionKeywords();
  say(
    `keywords ${JSON.stringify(
      keywords.map(({ description, keyword, name }) => [
        keyword,
        name,
        description,
      ]),
    )}`,
  );
  const { id } = keywords.find(({ name }) => name === FIXTURE);

  const slow = view.suggestFromExtension(id, "slow");
  const suggested = await view.suggestFromExtension(id, "is");
  say(`slow ${JSON.stringify((await slow).suggestions)}`);
  say(
    `suggested ${JSON.stringify([
      suggested.description,
      ...suggested.suggestions.map(({ content, description }) => [
        content,
        description,
      ]),
    ])}`,
  );

  // Entered while the fixture is typed to, which must not cancel it.
  view.enterToExtension(id, "one");

  const nobody = "a".repeat(32);
  const none = await view.suggestFromExtension(nobody, "is");
  say(`nobody ${JSON.stringify(none.suggestions)}`);
  view.enterToExtension(nobody, "nobody");

  await view.suggestFromExtension(id, "again");
  view.stopTypingToExtension();
  // The second has nobody to tell.
  view.stopTypingToExtension();
  say("done");
};

export const HostShell = (root, desktop) => {
  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  let started = false;
  const typeOnceShown = (view) => {
    // The page moves to `#ready` once it has loaded.
    if (!started && !view.loading && view.url.endsWith("#ready")) {
      started = true;
      say("shown");
      view.focus();
      typeTo(view, say).catch((error) => {
        say(`failed ${error.message}`);
      });
    }
  };

  let view;
  desktop.addEventListener("browserwindowschanged", () => {
    const [first] = desktop.browserWindows ?? [];
    if (view === undefined && first !== undefined) {
      // An explicit size: a replaced element with `auto` size takes its
      // intrinsic 300x150. `window` is set before attaching, since the element
      // reads it once, on asking for a guest.
      view = document.createElement("webview");
      view.style.position = "absolute";
      view.style.inset = "0";
      view.style.inlineSize = "100%";
      view.style.blockSize = "100%";
      view.style.border = "0";
      view.setAttribute("window", first.id);
      view.addEventListener("domicile-loading-change", () => {
        typeOnceShown(view);
      });
      root.append(view);
      // `#ready` may come after the last change of `loading`.
      setInterval(() => {
        typeOnceShown(view);
      }, 250);
    }
  });

  let installed = false;
  desktop.addEventListener("extensionschanged", () => {
    const badged = (desktop.extensions ?? []).some(
      (extension) => extension.name === FIXTURE && extension.badgeText === "on",
    );
    if (!installed && badged) {
      installed = true;
      say("installed");
    }
  });

  say("shell-loaded");
};
