// The shell for guard-session-bus-restart.sh. It shows a notification every
// second, and says when the notification server closes one.

export const HostShell = () => {
  let shown = 0;
  console.log("GUARD shell loaded");
  setInterval(() => {
    shown += 1;
    const title = `guard-${shown}`;
    new Notification(title).addEventListener("close", () => {
      console.log(`GUARD closed ${title}.`);
    });
  }, 1000);
};
