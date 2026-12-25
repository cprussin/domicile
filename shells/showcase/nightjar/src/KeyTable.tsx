/** The keys an empty session shows, and what they do. */
const KEYS = [
  ["super+enter", "terminal"],
  ["super+d", "run a command, or open anything"],
  ["super+b", "web page"],
  ["super+h j k l", "go to a pane"],
  ["super+shift+h j k l", "move a pane"],
  ["super+ctrl+h j k l", "resize a pane"],
  ["super+v, super+s", "open the next beside, below"],
  ["super+z, super+f", "zoom, fullscreen"],
  ["super+i", "swap a window's light and dark"],
  ["super+1 to 9", "go to a session"],
  ["super+ctrl+1 to 9", "send a pane to a session"],
  ["super+t", "what the desk is using"],
  ["super+w", "close"],
] as const;

export const KeyTable = () => (
  <dl className="keys">
    {KEYS.map(([keys, does]) => (
      <div key={keys}>
        <dt>{keys}</dt>
        <dd>{does}</dd>
      </div>
    ))}
  </dl>
);
