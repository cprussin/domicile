// Fixture for guard-extension-calls.sh. Once its page loads, makes each call
// the guard's CLAIMS name and prints `GUARD <claim> <answer>`.
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
// A block, so its names stay its own rather than the page's globals.
{
  const { runtime, tabs, windows } = globalThis.chrome;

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

  // Asks `read` again until `wanted` likes its answer, which is then the last.
  const until = async (read, wanted) => {
    let answer = await read();
    for (const end = Date.now() + PATIENCE_MS / 2; Date.now() < end; ) {
      if (wanted(answer)) {
        break;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
      answer = await read();
    }
    return answer;
  };

  const sizeOf = ({ width, height }) => `${width}x${height}`;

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
    await claim("window-size", async () =>
      sizeOf(await windows.get(page.windowId)),
    );
    // The shell draws every window at one size, whatever is asked.
    await claim("popup-size", async () => {
      const { id } = await windows.create({
        height: 300,
        type: "popup",
        url: page.url,
        width: 400,
      });
      const drawn = await until(
        () => windows.get(id),
        ({ width }) => width !== undefined,
      );
      await windows.remove(id);
      return sizeOf(drawn);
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
