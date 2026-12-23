/**
 * Calls `read` now, then once a `period` while the tab shows. A tab that comes
 * back reads at once only if a period has passed since its last read.
 *
 * @returns A function that stops it.
 */
export const poll = (
  read: () => void,
  period: number,
  tab: Tab = document,
): (() => void) => {
  let due = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const readIfDue = () => {
    if (due && !tab.hidden) {
      due = false;
      timer = setTimeout(() => {
        due = true;
        readIfDue();
      }, period);
      read();
    }
  };
  readIfDue();
  tab.addEventListener("visibilitychange", readIfDue);
  return () => {
    clearTimeout(timer);
    tab.removeEventListener("visibilitychange", readIfDue);
  };
};

type Tab = Pick<
  Document,
  "addEventListener" | "hidden" | "removeEventListener"
>;
