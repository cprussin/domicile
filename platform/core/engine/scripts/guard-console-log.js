// The shell for guard-console-log.sh. It logs a message of two
// lines, then an object.

export const HostShell = () => {
  console.log("GUARD shell first\nGUARD shell second");
  console.log("GUARD shell object", { at: [1, 2] });
};
