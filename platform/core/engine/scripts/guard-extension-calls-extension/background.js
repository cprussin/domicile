// Fixture for guard-extension-calls.sh. Once its page loads, makes each call
// the guard's CLAIMS name and prints `GUARD <claim> <answer>`.
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
// A block, so its names stay its own rather than the page's globals.
{
  const { runtime, tabs } = globalThis.chrome;

  // How long a call may take before it counts as unanswered.
  const PATIENCE_MS = 10_000;

  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const patience = () =>
    new Promise((resolve) => {
      setTimeout(() => {
        resolve("no answer");
      }, PATIENCE_MS);
    });

  const claim = async (name, call) => {
    try {
      say(`${name} ${await Promise.race([call(), patience()])}`);
    } catch (error) {
      say(`${name} refused ${error.message}`);
    }
  };

  // The tab DevTools' page says it inspects. The shell opens DevTools.
  const inspecting = new Promise((resolve) => {
    runtime.onMessage.addListener((message) => {
      resolve(message.inspecting);
    });
  });

  const start = async (page) => {
    await claim("devtools-tab-id", async () => {
      const id = await inspecting;
      return id === String(page.id) ? "the page's" : id;
    });
    say("done");
  };

  let started = false;
  tabs.onUpdated.addListener((_id, change, tab) => {
    if (
      !started &&
      change.status === "complete" &&
      tab.url.startsWith("http")
    ) {
      started = true;
      start(tab).catch((error) => {
        say(`failed ${error.message}`);
      });
    }
  });
  say("listening");
}
