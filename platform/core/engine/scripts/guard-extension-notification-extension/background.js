// Fixture for guard-extension-notification.sh: shows one notification, titled as
// the guard waits for, and logs `GUARD notified`, or why it could not.
//
// Read from `globalThis` because the repo's linter does not know the
// extension global `chrome`.
// A block, so its names stay its own rather than the page's globals.
{
  const { notifications } = globalThis.chrome;

  // chrome.notifications refuses one with no icon: a plain square.
  const icon = async () => {
    const canvas = new OffscreenCanvas(48, 48);
    canvas.getContext("2d").fillRect(0, 0, 48, 48);
    const png = await canvas.convertToBlob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.addEventListener("load", () => {
        resolve(reader.result);
      });
      reader.readAsDataURL(png);
    });
  };

  const notify = async () => {
    await notifications.create({
      iconUrl: await icon(),
      message: "Its application is this extension.",
      title: "from-an-extension",
      type: "basic",
    });
  };

  notify().then(
    () => {
      console.log("GUARD notified");
    },
    (error) => {
      console.log(`GUARD failed ${error.message}`);
    },
  );
}
