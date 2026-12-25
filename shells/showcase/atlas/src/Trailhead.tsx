import type { Box } from "@domicile-desktop/sdk/desktop/windows";

const KEYS = [
  ["Super + Enter", "Open a terminal"],
  ["Super + D", "Go to a place, an app or a page"],
  ["Super + O", "See the whole map"],
  ["Super + arrows", "Go to the next window that way"],
  ["Super + N", "Stick a note on the map"],
  ["Super + P", "Name a place"],
] as const;

/** The board an empty map greets the user with. */
export const Trailhead = ({ view }: { view: Box }) => (
  <div
    className="trailhead"
    style={{ left: view.x + view.width / 2, top: view.y + view.height / 2 }}
  >
    <h2>Welcome to the map</h2>
    <p>
      Windows stay where you put them. Drag the map to look around, and
      right-click it to write on it.
    </p>
    <dl>
      {KEYS.map(([keys, does]) => (
        <div key={keys}>
          <dt>{keys}</dt>
          <dd>{does}</dd>
        </div>
      ))}
    </dl>
  </div>
);
