// The shell guard-next-compositor-is-told.sh drives. It says it syncs frames,
// asks for files, and then says nothing more: what the next compositor hears,
// the engine tells it.
//
//   GUARD asked               both were said
//   GUARD replaced            `compositorreplaced` fired

export const HostShell = (_root, desktop) => {
  desktop.addEventListener("compositorreplaced", () => {
    console.log("GUARD replaced");
  });
  desktop.syncFrames();
  // Never answered: the compositor hangs up as it hears it.
  void desktop.searchFiles("lost");
  console.log("GUARD asked");
};
