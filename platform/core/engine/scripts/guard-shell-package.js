// The shell guard-shell-package.sh serves, twice. Listening binds the channel,
// whose `hello` the guard reads.
export const HostShell = (_root, desktop) => {
  desktop.addEventListener("idlechanged", () => undefined);
};
