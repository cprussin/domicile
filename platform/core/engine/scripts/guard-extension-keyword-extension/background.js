// Fixture for guard-extension-keyword.sh: takes what is typed after its
// keyword, `dk`, and logs what it hears:
//
//   GUARD heard started
//   GUARD heard changed <text>
//   GUARD heard entered <text> <disposition>
//   GUARD heard cancelled
//   GUARD acted on <title>     it read the page with the activeTab that Enter
//                              gives it; it has no host permission
//   GUARD failed <message>     it could not, or another call failed
//
// It suggests two lines for each text but `slow`, which it never answers.
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
// A block, so its names stay its own rather than the page's globals.
{
  const { action, omnibox, scripting, tabs } = globalThis.chrome;

  const say = (what) => {
    console.log(`GUARD ${what}`);
  };
  const failed = (error) => {
    say(`failed ${error.message}`);
  };

  omnibox.onInputStarted.addListener(() => {
    say("heard started");
  });
  omnibox.onInputChanged.addListener((text, suggest) => {
    say(`heard changed ${text}`);
    if (text !== "slow") {
      suggest([
        { content: "one", description: `<match>${text}</match> &amp; one` },
        { content: "two", description: `${text} two` },
      ]);
    }
  });
  omnibox.onInputCancelled.addListener(() => {
    say("heard cancelled");
  });
  omnibox.onInputEntered.addListener((text, disposition) => {
    say(`heard entered ${text} ${disposition}`);
    tabs
      .query({ active: true, lastFocusedWindow: true })
      .then(([tab]) =>
        scripting.executeScript({
          func: () => document.title,
          target: { tabId: tab.id },
        }),
      )
      .then(([{ result }]) => {
        say(`acted on ${result}`);
      })
      .catch(failed);
  });

  // Badged last: the shell waits for the badge before it types.
  omnibox
    .setDefaultSuggestion({ description: "Guard <match>%s</match>" })
    .then(() => action.setBadgeText({ text: "on" }))
    .catch(failed);
}
