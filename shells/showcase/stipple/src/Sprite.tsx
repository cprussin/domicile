type Props = {
  /** One of `sprites.ts`' pictures. */
  rows: readonly string[];
  /** CSS pixels to each of its pixels. */
  scale?: number | undefined;
};

/** A picture in pixels, black in the text's color. Decoration only. */
export const Sprite = ({ rows, scale = 2 }: Props) => {
  const columns = Math.max(...rows.map((row) => row.length));
  return (
    <svg
      aria-hidden="true"
      height={rows.length * scale}
      shapeRendering="crispEdges"
      viewBox={`0 0 ${columns} ${rows.length}`}
      width={columns * scale}
    >
      <path d={drawn(rows, ".")} data-paper="" />
      <path d={drawn(rows, "#")} fill="currentColor" />
    </svg>
  );
};

/** A square for each `ink` in `rows`. */
const drawn = (rows: readonly string[], ink: string): string =>
  rows
    .flatMap((row, y) =>
      [...row].flatMap((dot, x) => (dot === ink ? [`M${x} ${y}h1v1h-1z`] : [])),
    )
    .join("");
