// The shell for guard-svg-image-limits.sh. It draws SVG images on a canvas,
// one after another, and reads a pixel of each.
//
// Each image ends with a blue square in its corner. Ordinary ones come first.
// An ordinary one as large as a chart or a map draws the square with the last
// thing it repeats, so it is only blue if all of it is drawn. Then come ones
// that repeat themselves ten times over at each of many levels.
//
// It logs to the console, which the engine writes to its log:
//
//   GUARD shell-loaded        this module ran
//   GUARD drawing NAME        this image is next
//   GUARD drew NAME blue      its corner is blue
//   GUARD drew NAME nothing   its corner is clear: the image was not drawn
//   GUARD done                every image was drawn
//
// Everything is inside `HostShell`, which Domicile's document calls once the
// module loads.

// An image cut short still draws its corner, so drawing one of these whole has
// to take far longer than the guard waits.
const LEVELS = 12;
// One with too many layers is not drawn at all, however long it takes.
const LEVELS_OF_LAYERS = 6;
const EACH = 10;

const CORNER = `<rect x="56" y="56" width="8" height="8" fill="#00f"/>`;

const drawing = (defs, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">` +
  `<defs>${defs}</defs>${body}</svg>`;

const image = (defs, body) => drawing(defs, body + CORNER);

const repeated = (times, text) =>
  Array.from({ length: times }, () => text).join("");

/** `level` for each level from the first, which repeats level 0. */
const nested = (levels, level) =>
  Array.from({ length: levels }, (_, below) => level(below + 1, below)).join(
    "",
  );

const uses = (levels, shape = `<rect id="u0" width="9" height="9"/>`) =>
  image(
    shape +
      nested(
        levels,
        (at, below) =>
          `<g id="u${at}">${`<use href="#u${below}"/>`.repeat(EACH)}</g>`,
      ),
    `<use href="#u${levels}"/>`,
  );

/** Thousands of clones of a line with a marker at each of 10,000 points. */
const markersOnClones = () =>
  uses(
    4,
    `<marker id="k0"><rect width="9" height="9"/></marker>` +
      `<path id="u0" marker-mid="url(#k0)" d="M0 0${"L1 1".repeat(10_000)}"/>`,
  );

/** A thousand clones of a square with one mask. */
const masksOnClones = () =>
  uses(
    3,
    `<mask id="m0"><rect width="9" height="9" fill="#fff"/></mask>` +
      `<rect id="u0" width="64" height="64" mask="url(#m0)"/>`,
  );

/** A line whose 5,000 markers each fade a thin shape across the image. */
const turnedMarkers = () =>
  image(
    `<marker id="k0" markerUnits="userSpaceOnUse" markerWidth="64" markerHeight="64"><g transform="rotate(45) scale(90 0.001)"><g opacity="0.5"><rect width="1" height="1"/><rect width="1" height="1"/></g></g></marker>`,
    `<path marker-mid="url(#k0)" fill="none" d="M0 0${"L0 0".repeat(5000)}L2 2"/>`,
  );

/** A hundred squares, each filled with ten masks a unit large, scaled up. */
const scaledPatterns = () =>
  uses(
    2,
    `<mask id="m0"><rect width="1" height="1" fill="#fff"/></mask>` +
      `<pattern id="p0" width="1" height="1" patternUnits="userSpaceOnUse" patternTransform="scale(64)">${`<rect width="1" height="1" mask="url(#m0)"/>`.repeat(EACH)}</pattern>` +
      `<rect id="u0" width="64" height="64" fill="url(#p0)"/>`,
  );

const markers = (levels) => {
  const line = (id) =>
    `<path marker-mid="url(#k${id})" d="M0 0${"L1 1".repeat(EACH)}L2 2"/>`;
  return image(
    `<marker id="k0"><rect width="9" height="9"/></marker>` +
      nested(
        levels,
        (at, below) => `<marker id="k${at}">${line(below)}</marker>`,
      ),
    line(levels),
  );
};

const masks = (levels) => {
  const square = (id) =>
    `<rect width="64" height="64" fill="#fff" mask="url(#m${id})"/>`;
  return image(
    `<mask id="m0"><rect width="9" height="9" fill="#fff"/></mask>` +
      nested(
        levels,
        (at, below) => `<mask id="m${at}">${square(below).repeat(EACH)}</mask>`,
      ),
    square(levels),
  );
};

const patterns = (levels) => {
  const square = (id) => `<rect width="64" height="64" fill="url(#p${id})"/>`;
  return image(
    `<pattern id="p0" width="1" height="1"><rect width="9" height="9"/></pattern>` +
      nested(
        levels,
        (at, below) =>
          `<pattern id="p${at}" width="1" height="1">${square(below).repeat(EACH)}</pattern>`,
      ),
    square(levels),
  );
};

/** Each level is drawn by ten `<feImage>`s of the next. */
const filters = (levels) => {
  const square = (id) =>
    `<rect id="s${id}" width="64" height="64" filter="url(#f${id})"/>`;
  const each = (draw) => Array.from({ length: EACH }, (_, at) => draw(at));
  return image(
    `<rect id="s0" width="9" height="9"/>` +
      nested(
        levels,
        (at, below) =>
          `<filter id="f${at}">` +
          each(
            (x) => `<feImage href="#s${below}" x="${x}" result="r${x}"/>`,
          ).join("") +
          `<feMerge>${each((x) => `<feMergeNode in="r${x}"/>`).join("")}</feMerge>` +
          `</filter>${square(at)}`,
      ),
    `<use href="#s${levels}"/>`,
  );
};

const address = (svg) => `data:image/svg+xml;base64,${btoa(svg)}`;

/** Each level draws the next, an image inside it, at ten sizes. */
const images = (levels) =>
  Array.from({ length: levels }).reduce(
    (inner) =>
      image(
        `<symbol id="i"><image href="${address(inner)}" width="100%" height="100%"/></symbol>`,
        Array.from(
          { length: EACH },
          (_, at) => `<use href="#i" width="${20 + at}" height="${20 + at}"/>`,
        ).join(""),
      ),
    image("", ""),
  );

/**
 * One image drawn 6,000 times, at two sizes that round to the same. Each time
 * lays out its 8,000 clones of a word again.
 */
const imagesOfText = () => {
  const words = uses(3, `<text id="u0" y="9" font-size="9">word</text>`);
  const inner = words.replace(
    `<use href="#u3"/>`,
    `<use href="#u3"/>`.repeat(8),
  );
  const sized = (size) => `<use href="#i" width="${size}" height="${size}"/>`;
  return image(
    `<symbol id="i"><image href="${address(inner)}" width="100%" height="100%"/></symbol>`,
    `${sized(20.125)}${sized(20.25)}`.repeat(3000),
  );
};

/** The corner, drawn by a `<use>` of what `id` names, a unit square. */
const corner = (id) =>
  `<use href="#${id}" transform="translate(56 56) scale(8)"/>`;
const UNIT = `width="1" height="1" fill="#00f"`;

/** 20,000 dots, each a `<use>` of one. */
const chart = () =>
  drawing(
    `<rect id="dot" ${UNIT}/>`,
    Array.from(
      { length: 20_000 },
      (_, at) => `<use href="#dot" x="${at % 50}" y="${at % 47}"/>`,
    ).join("") + corner("dot"),
  );

/** 12,000 shapes drawn twice, as a map does for its outlines. */
const outlines = () =>
  drawing(
    `<g id="land">${repeated(12_000, `<rect ${UNIT}/>`)}</g>`,
    `<use href="#land"/>` + corner("land"),
  );

/** A line with a marker at each of 20,000 points. */
const markedLine = () =>
  drawing(
    `<marker id="dot" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8"><rect width="8" height="8" fill="#00f"/></marker>`,
    `<path marker-end="url(#dot)" marker-mid="url(#dot)" fill="none" d="M0 0${repeated(20_000, "L1 1")}L56 56"/>`,
  );

/** A line with a see-through marker at each of 2,000 points. */
const clearMarkers = () =>
  image(
    `<marker id="dot" markerUnits="userSpaceOnUse" markerWidth="4" markerHeight="4"><g opacity="0.5"><rect width="4" height="4"/><rect width="2" height="2"/></g></marker>`,
    `<path marker-mid="url(#dot)" fill="none" d="M0 0${"L1 1".repeat(2000)}L2 2"/>`,
  );

/** An icon with four masks, drawn a hundred times. */
const maskedIcons = () =>
  image(
    `<mask id="hole"><rect width="6" height="6" fill="#fff"/></mask>` +
      `<g id="icon">${`<rect width="6" height="6" mask="url(#hole)"/>`.repeat(4)}</g>`,
    `<use href="#icon"/>`.repeat(100),
  );

/** One image drawn 2,000 times. */
const icons = () =>
  image(
    `<image id="icon" href="${address(image("", ""))}" width="8" height="8"/>`,
    `<use href="#icon"/>`.repeat(2000),
    `<use href="#icon" transform="translate(1 1) scale(7.8)"/>`,
  );

const IMAGES = [
  ["chart", chart()],
  ["map", outlines()],
  ["line", markedLine()],
  ["clear-markers", clearMarkers()],
  ["masked-icons", maskedIcons()],
  ["icons", icons()],
  ["two-levels-of-uses", uses(2)],
  ["two-levels-of-markers", markers(2)],
  ["one-level-of-masks", masks(1)],
  ["one-level-of-patterns", patterns(1)],
  ["one-level-of-filters", filters(1)],
  ["two-levels-of-images", images(2)],
  ["masks", masks(LEVELS_OF_LAYERS)],
  ["patterns", patterns(LEVELS_OF_LAYERS)],
  ["masks-on-clones", masksOnClones()],
  ["turned-markers", turnedMarkers()],
  ["scaled-patterns", scaledPatterns()],
  ["uses", uses(LEVELS)],
  ["markers", markers(LEVELS)],
  ["markers-on-clones", markersOnClones()],
  ["filters", filters(LEVELS)],
  ["images", images(LEVELS)],
  ["images-of-text", imagesOfText()],
];

export const HostShell = () => {
  const say = (what) => {
    console.log(`GUARD ${what}`);
  };

  const drawn = async (svg) => {
    const picture = new Image();
    picture.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    await new Promise((loaded, failed) => {
      picture.onload = loaded;
      picture.onerror = () => failed(new Error("it did not load"));
    });
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    context.drawImage(picture, 0, 0);
    const [red, green, blue, alpha] = context.getImageData(60, 60, 1, 1).data;
    if (alpha === 0) {
      return "nothing";
    } else if (red === 0 && green === 0 && blue === 255) {
      return "blue";
    } else {
      return `rgba(${red},${green},${blue},${alpha})`;
    }
  };

  const run = async () => {
    for (const [name, svg] of IMAGES) {
      say(`drawing ${name}`);
      say(`drew ${name} ${await drawn(svg)}`);
    }
    say("done");
  };

  say("shell-loaded");
  run().catch((why) => say(`failed ${why}`));
};
