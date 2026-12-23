// The script of spike-css-page.html, a file of its own: a shell's page runs only scripts
// from the shell root, not inline ones.
(() => {
  // Must match css_parity_layout.h.
  const GRID_LEFT = 16;
  const GRID_TOP = 16;
  const CELL_WIDTH = 560;
  const CELL_HEIGHT = 190;
  const COLUMN_GAP = 24;
  const ROW_GAP = 10;
  const COLUMNS = 2;
  const BOX_WIDTH = 120;
  const BOX_HEIGHT = 90;

  const DEFAULT_COLOR = "00C853";

  // In the order css_parity_layout.h's kCells lists them. `filtered` is which
  // halves the backdrop-filter run stacks its filtering element over, and is
  // read only on that run.
  //
  // The baseline cell never takes one, and the reason is the cell below it in
  // this list rather than the baseline itself: the negative control's <app>
  // half is compared against the baseline's and has to be pixel-identical to
  // it, and that half is unfiltered because the filter has to be the only
  // difference between the control's two halves. It suits the producer's two
  // absolute reads as well — whether a surface arrived at all, and the point
  // the latency loop samples — since both are the center of this cell's <app>
  // and neither means anything through a filter.
  const CELLS = [
    {
      backdrop: true,
      controlColor: undefined,
      filtered: undefined,
      property: undefined,
      stack: false,
    },
    {
      backdrop: false,
      controlColor: undefined,
      filtered: "both",
      property: "p-zindex",
      stack: true,
    },
    {
      backdrop: true,
      controlColor: undefined,
      filtered: "both",
      property: "p-transform",
      stack: false,
    },
    {
      backdrop: true,
      controlColor: undefined,
      filtered: "both",
      property: "p-borderradius",
      stack: false,
    },
    {
      backdrop: true,
      controlColor: undefined,
      filtered: "both",
      property: "p-opacity",
      stack: false,
    },
    {
      backdrop: true,
      controlColor: undefined,
      filtered: "both",
      property: "p-blur",
      stack: false,
    },
    {
      backdrop: true,
      controlColor: undefined,
      filtered: "both",
      property: "p-blend",
      stack: false,
    },
    // The control the diff has to notice, which each run makes different its
    // own way: a color the producer never submits, or — where that would be no
    // control at all — the filter on one half and not the other. Everything
    // else about it is a baseline cell.
    {
      backdrop: true,
      controlColor: "#ff1744",
      filtered: "control",
      property: undefined,
      stack: false,
    },
  ];

  /**
   * The color the producer submits, which every control element is filled
   * with. There is no channel from this page to the producer, so the harness
   * is what makes the two agree.
   *
   * A value this cannot read would compare an <app> against the wrong color
   * and report every cell as a failure, so it throws instead of carrying on
   * with a default.
   */
  const parseColor = (raw) => {
    if (/^[0-9a-fA-F]{6}$/.test(raw)) {
      return "#" + raw;
    } else {
      throw new Error('?color= wants RRGGBB hex, got "' + raw + '"');
    }
  };

  const COLOR = parseColor(
    new URLSearchParams(location.search).get("color") ?? DEFAULT_COLOR,
  );

  // The one window this page measures against, and every element here names
  // it on purpose: the measurement is several <app> elements against ONE
  // producer, laid out beside ordinary elements, so they have to be the same
  // window. Elements naming different apps get different surfaces — see
  // ExternalSurfaceEmbedder's AllocatorForApp.
  //
  // `domicile-spike` is what surface_producer.cc registers, which is the
  // producer every script that drives this page runs. The scripts pass it
  // explicitly anyway: the default is a convenience for opening the page by
  // hand, and a page whose app id is wrong does not fail, it waits — the
  // browser holds an embed until that app has a producer, and an app that
  // never turns up is an embed that never resolves.
  const APP_ID =
    new URLSearchParams(location.search).get("app") ?? "domicile-spike";

  // Which run this is: the CSS value the filtering element carries, or nothing
  // at all for the plain table. guard-css-and-resize.sh is what passes it.
  const BACKDROP_FILTER =
    new URLSearchParams(location.search).get("backdrop-filter") ?? undefined;

  /**
   * What the ordinary element in a cell is filled with.
   *
   * The producer's color everywhere but the negative control, which the plain
   * run makes different with a color the producer never submits. The
   * backdrop-filter run cannot use that one: a wrong color makes those halves
   * differ whether or not the filter did anything, and that cell is the whole
   * of what says the filter did something. So on that run it goes back to the
   * producer's color and the filter is left as the only difference.
   */
  const controlColorOf = (spec) =>
    BACKDROP_FILTER === undefined ? (spec.controlColor ?? COLOR) : COLOR;

  /**
   * Whether this half of this cell is one the filtering element goes over.
   *
   * Both halves of every property cell, because the question the run asks is
   * whether an <app> under a filter is a <div> under one; the ordinary half
   * alone of the negative control, because that cell's job is to differ.
   */
  const isFiltered = (spec, side) =>
    BACKDROP_FILTER !== undefined &&
    (spec.filtered === "both" ||
      (spec.filtered === "control" && side === "control-half"));

  /**
   * The filtering element, carrying the value this run was asked for.
   *
   * A value the engine does not parse is dropped on assignment and leaves an
   * element that filters nothing, which is a whole table passing about a
   * filter that was never there — so this reads the property back and throws
   * rather than laying out a run that cannot fail.
   */
  const buildFilter = (value) => {
    const filter = document.createElement("div");
    filter.className = "filter";
    filter.style.backdropFilter = value;
    if (filter.style.backdropFilter === "") {
      throw new Error(
        '?backdrop-filter= is not a value this engine parses: "' + value + '"',
      );
    } else {
      return filter;
    }
  };

  /**
   * Builds one half of a cell: the backdrop or the stack it composites
   * against, and the element under test.
   *
   * The stacking cell puts the element under test FIRST in document order, so
   * that the two ordinary elements it has to interleave with come after it.
   * That is what makes the cell discriminating: with z-index honored the
   * element paints above `under` and below `over`, and with z-index ignored it
   * would fall back to document order and `under` would cover it. Building it
   * the other way round — the way that reads more naturally — passes whether
   * z-index works or not, because document order already puts it where
   * z-index would.
   */
  const buildHalf = (spec, side, box) => {
    const half = document.createElement("div");
    half.className = "half " + side;
    if (spec.backdrop) {
      const backdrop = document.createElement("div");
      backdrop.className = "backdrop";
      half.append(backdrop);
    }
    box.className =
      "box" + (spec.property === undefined ? "" : " " + spec.property);
    half.append(box);
    if (spec.stack) {
      for (const name of ["under", "over"]) {
        const neighbor = document.createElement("div");
        neighbor.className = name;
        half.append(neighbor);
      }
    }
    if (isFiltered(spec, side)) {
      half.append(buildFilter(BACKDROP_FILTER));
    }
    return half;
  };

  /** Builds one cell and returns the <app> in it. */
  const buildCell = (spec, index) => {
    const cell = document.createElement("div");
    cell.className = "cell";
    cell.style.left =
      GRID_LEFT + (index % COLUMNS) * (CELL_WIDTH + COLUMN_GAP) + "px";
    cell.style.top =
      GRID_TOP + Math.floor(index / COLUMNS) * (CELL_HEIGHT + ROW_GAP) + "px";

    // The fork's own element, not a <canvas> with a method on it. `app-id` is
    // a reflected content attribute, so this is the whole of pointing it at a
    // window: there is nothing to call and nothing to await. The box comes
    // from `.box` in the stylesheet, which is also what the producer is
    // configured at — LayoutAppSurface reports the laid-out box and the
    // element re-embeds at it, so BOX_WIDTH and BOX_HEIGHT are the
    // stylesheet's to state and only css_parity_layout.h's to agree with.
    const app = document.createElement("app");
    app.setAttribute("app-id", APP_ID);

    const control = document.createElement("div");
    control.style.background = controlColorOf(spec);

    cell.append(buildHalf(spec, "app-half", app));
    cell.append(buildHalf(spec, "control-half", control));
    document.body.append(cell);
    return app;
  };

  const apps = CELLS.map(buildCell);

  // WHAT THE HARNESS READS BACK, and the one thing about this run a table of
  // pixels cannot report. `?backdrop-filter=` is a parameter on the page the
  // plain run also uses, so a page that never read it lays that run out
  // instead: eight cells that pass, about a filter that was never there.
  // guard-css-and-resize.sh greps the engine's log for this line and fails the
  // run without it. Printed after the cells are built and the value has been
  // through the engine's parser, so it reports what is on them rather than
  // what was asked for.
  if (BACKDROP_FILTER !== undefined) {
    console.log(
      "domicile: backdrop-filter " +
        BACKDROP_FILTER +
        " is over " +
        "every property cell and over the ordinary half of the " +
        "negative control.",
    );
  }

  // WHAT A PAGE CAN AND CANNOT SEE THROUGH THE NATIVE TAG. Through the canvas
  // this was a promise, and a rejected one named its own reason. `<app>` has
  // neither: the element asks the browser from layout and the browser holds
  // the reply until a producer has registered that app id, so "embedded",
  // "refused" and "still waiting" are all the same silence from here.
  //
  // Which does not make the diagnostic pointless, it moves it. A wrong app id
  // and a page that never laid out look identical in the pixels — both are a
  // cell with no window in it — and the box is what tells them apart. An <app>
  // with no box never asks at all: `Embed()` returns at its empty-size guard,
  // which is how a window that is never asked for became a window that never
  // arrives, for two days, with nothing logged anywhere. So this reports the
  // boxes and says plainly that the embed is not something it can report.
  const EMBED_DEADLINE_MS = 20_000;

  /** Each <app>'s laid-out box, as `120x90`, in the order the cells are in. */
  const boxes = () =>
    apps
      .map((app) => app.getBoundingClientRect())
      .map((rect) => Math.round(rect.width) + "x" + Math.round(rect.height))
      .join(" ");

  // `window.HTMLAppElement` rather than `instanceof`, which would throw on the
  // name before it could answer. Outside the fork — or with the feature off —
  // <app> parses as an HTMLUnknownElement that takes a box and shows nothing,
  // so every cell would compare an empty box against a filled one and the
  // whole table would read as a failure of CSS.
  if (window.HTMLAppElement === undefined) {
    console.log(
      "domicile: <app> is not an element this engine knows, so " +
        "nothing here can embed. Either this is not the fork, or " +
        "DomicileExternalSurface is off.",
    );
  } else {
    setTimeout(() => {
      console.log(
        "domicile: " +
          apps.length +
          ' <app> elements naming "' +
          APP_ID +
          '", boxes ' +
          boxes() +
          ", expected " +
          BOX_WIDTH +
          "x" +
          BOX_HEIGHT +
          " each. Whether the browser " +
          "answered any of them is not visible from this page: an " +
          "<app> embeds from layout and the browser holds the reply " +
          "until that app has a producer. A box of 0x0 is the one " +
          "failure this can see — that element never asked.",
      );
    }, EMBED_DEADLINE_MS);
  }
})();
