import { ModalFilePicker } from "@domicile-desktop/manganese-portal-dialog/ModalFilePicker";
import { usePicking } from "@domicile-desktop/manganese-portal-dialog/picking";
import type { PortalDialogProps } from "@domicile-desktop/manganese-portal-dialog/portal-dialog-props";
import type { Presence } from "@domicile-desktop/manganese-portal-dialog/presence";
import type {
  PageRange,
  PortalAnswer,
  PortalKind,
  PrintBody,
  Printer,
  PrintOptions,
} from "@domicile-desktop/sdk/portal";
import {
  PortalAnswer as Answer,
  ColorMode,
  Orientation,
  PrintPreview,
  PrintQuality,
  Sides,
} from "@domicile-desktop/sdk/portal";
import { Button } from "@domicile-desktop/sdk-component-library/Button";
import { Field } from "@domicile-desktop/sdk-component-library/Field";
import { ChooserMode } from "@domicile-desktop/sdk-component-library/file-request";
import type { Folders } from "@domicile-desktop/sdk-component-library/folders";
import { Input } from "@domicile-desktop/sdk-component-library/Input";
import { ModalDialog } from "@domicile-desktop/sdk-component-library/ModalDialog";
import { Select } from "@domicile-desktop/sdk-component-library/Select";
import { FilePdfIcon } from "@phosphor-icons/react/dist/ssr/FilePdf";
import { PrinterIcon } from "@phosphor-icons/react/dist/ssr/Printer";
import { useState } from "react";
import { css } from "../styled-system/css";
import { grid } from "../styled-system/patterns";
import { PreviewedPages } from "./PreviewedPages";
import { pageRanges } from "./page-ranges";
import type { PrintPortals } from "./print-portals";
import { pickedPages, sheetsOfPaper } from "./sheets";
import { PagesKind, usePrintPages } from "./usePrintPages";

const SIDES = {
  [Sides.OneSided]: "Off",
  [Sides.TwoSidedLongEdge]: "Long edge",
  [Sides.TwoSidedShortEdge]: "Short edge",
} as const;

const COLOR_MODES = {
  [ColorMode.Color]: "Color",
  [ColorMode.Monochrome]: "Black and white",
} as const;

const ORIENTATIONS = {
  [Orientation.Portrait]: "Portrait",
  [Orientation.Landscape]: "Landscape",
  [Orientation.ReverseLandscape]: "Landscape, upside down",
  [Orientation.ReversePortrait]: "Portrait, upside down",
} as const;

const QUALITIES = {
  [PrintQuality.Draft]: "Draft",
  [PrintQuality.Normal]: "Normal",
  [PrintQuality.High]: "High",
} as const;

/** Whether to print every page or the ones typed. */
enum PageChoice {
  All,
  Custom,
}

const PAGE_CHOICES = [
  { label: "All", value: PageChoice.All },
  { label: "Custom", value: PageChoice.Custom },
] as const;

/** {@link PrintDialog}, drawn for a {@link PortalKind.Print} request. */
export const PrintPortalDialog = ({
  answer,
  asker,
  domicile,
  folders,
  presence,
  request,
  screen,
}: PortalDialogProps<PortalKind.Print>) => (
  <PrintDialog
    answer={answer}
    // A browser window's page has no id.
    asker={request.appId === "" ? undefined : asker}
    body={request.body}
    dialog={request.id}
    folders={folders}
    portals={domicile.portals}
    presence={presence}
    screen={screen}
  />
);

type Props = {
  answer: (answer: PortalAnswer) => void;
  /** Who asks, as the dialog names them, if known. */
  asker: string | undefined;
  body: PrintBody;
  /** The request's id. */
  dialog: number;
  /** The folders the PDF's file picker browses. */
  folders: Folders;
  portals: PrintPortals;
  /** Whether it is up; see {@link Presence}. */
  presence: Presence;
  screen: string | undefined;
};

/**
 * A print dialog: a printer or Save to PDF, and the options each supports.
 * Saving to a PDF picks its file after. Dismissing it cancels. The pages show
 * beside the options, or behind a Preview button where the application makes
 * its document only once the dialog closes.
 */
export const PrintDialog = ({
  answer,
  asker,
  body,
  dialog: request,
  folders,
  portals,
  presence,
  screen,
}: Props) => {
  const [chosen, setChosen] = useState(() => startingChoice(body));
  const { dialog, picker, setPicking } = usePicking(presence);
  const options = readOptions(chosen);
  const pdf = chosen.printer === body.pdf;
  const pages = usePrintPages(request, body.preview, chosen.options, portals);
  const twoSided = (chosen.options.sides ?? Sides.OneSided) !== Sides.OneSided;
  const printed =
    pages.kind === PagesKind.Drawn && options !== undefined
      ? pickedPages(pages.print.pages, options.pages).length
      : undefined;
  const form = (
    <div className={formStyles}>
      <div className={wideStyles}>
        <Field
          hint={
            body.printers.length === 0 ? "No printers are set up." : undefined
          }
          label="Destination"
        >
          <Select
            onValueChange={(picked) => {
              if (picked !== null) {
                setChosen(movedTo(picked, chosen));
              }
            }}
            options={[...body.printers, body.pdf].map((listed) => ({
              label: (
                <span className={destinationStyles}>
                  <DestinationIcon pdf={listed === body.pdf} />
                  {nameOf(listed)}
                </span>
              ),
              textLabel: nameOf(listed),
              value: listed,
            }))}
            prefixIcon={<DestinationIcon pdf={pdf} />}
            value={chosen.printer}
          />
        </Field>
      </div>
      <Options
        chosen={chosen}
        laidOut={body.preview === PrintPreview.Prepared}
        onChange={setChosen}
      />
    </div>
  );
  return (
    <>
      {picker !== undefined && options !== undefined && (
        <PdfPicker
          answer={answer}
          back={() => {
            setPicking(false);
          }}
          body={body}
          folders={folders}
          options={options}
          presence={picker}
          screen={screen}
        />
      )}
      <ModalDialog
        closeButton={false}
        footer={
          <>
            {printed !== undefined && options !== undefined && (
              <span className={countStyles} role="status">
                {pdf
                  ? counted(printed, "page", "pages")
                  : counted(
                      sheetsOfPaper(printed, twoSided, options.copies),
                      "sheet of paper",
                      "sheets of paper",
                    )}
              </span>
            )}
            <Button
              onClick={() => {
                answer(Answer.Canceled());
              }}
              variant="outline"
            >
              Cancel
            </Button>
            {body.preview === PrintPreview.Offered && (
              <Button
                disabled={options === undefined}
                onClick={() => {
                  if (options !== undefined) {
                    answer(
                      Answer.PreviewPrint(
                        pdf ? undefined : chosen.printer.name,
                        options,
                      ),
                    );
                  }
                }}
                variant="outline"
              >
                Preview
              </Button>
            )}
            <Button
              disabled={options === undefined || printed === 0}
              onClick={() => {
                if (options !== undefined) {
                  if (pdf) {
                    setPicking(true);
                  } else {
                    answer(Answer.Print(chosen.printer.name, options));
                  }
                }
              }}
              variant="accent"
            >
              {pdf ? "Save…" : (body.acceptLabel ?? "Print")}
            </Button>
          </>
        }
        onOpenChange={(open) => {
          if (!open) {
            answer(Answer.Canceled());
          }
        }}
        {...dialog}
        screen={screen}
        size={pages.kind === PagesKind.None ? "md" : "lg"}
        title="Print"
      >
        <p className={askerStyles}>
          {asker === undefined
            ? `“${body.title}”`
            : `${asker} prints “${body.title}”`}
        </p>
        {pages.kind === PagesKind.None ? (
          form
        ) : (
          <div className={besideStyles}>
            <PreviewedPages
              dialog={request}
              grayscale={chosen.options.colorMode === ColorMode.Monochrome}
              pages={pages}
              picked={options?.pages ?? []}
              portals={portals}
              twoSided={twoSided}
            />
            <div className={optionsStyles}>
              {form}
              {body.preview === PrintPreview.Prepared && (
                <p className={laidOutStyles}>{laidOut(chosen)}</p>
              )}
            </div>
          </div>
        )}
      </ModalDialog>
    </>
  );
};

const DestinationIcon = ({ pdf }: { pdf: boolean }) =>
  pdf ? <FilePdfIcon /> : <PrinterIcon />;

/** A printer and the options as the user has set them so far. */
type Chosen = {
  /** As typed. */
  copies: string;
  pageChoice: PageChoice;
  /** As typed. */
  pages: string;
  options: PrintOptions;
  printer: Printer;
};

/** The options `chosen.printer` supports, each in a labeled field. */
const Options = ({
  chosen,
  laidOut,
  onChange,
}: {
  chosen: Chosen;
  /** Whether the paper and layout are settled, so not offered. */
  laidOut: boolean;
  onChange: (chosen: Chosen) => void;
}) => {
  const { options, printer } = chosen;
  const set = (changed: Partial<PrintOptions>) => {
    onChange({ ...chosen, options: { ...options, ...changed } });
  };
  const custom = chosen.pageChoice === PageChoice.Custom;
  return (
    <>
      {printer.pageRanges && (
        <div className={pagesStyles}>
          <Field label="Pages">
            <Select
              onValueChange={(pageChoice) => {
                if (pageChoice !== null) {
                  onChange({ ...chosen, pageChoice });
                }
              }}
              options={PAGE_CHOICES}
              value={chosen.pageChoice}
            />
          </Field>
          {custom && (
            <Field
              invalid={chosen.pages !== "" && pagesOf(chosen) === undefined}
            >
              <Input
                aria-label="Page range"
                autoFocus
                onChange={(event) => {
                  onChange({ ...chosen, pages: event.target.value });
                }}
                placeholder="e.g. 1-3, 5"
                value={chosen.pages}
              />
            </Field>
          )}
        </div>
      )}
      {printer.copiesMax > 1 && (
        <Field label="Copies">
          <Input
            max={printer.copiesMax}
            min={1}
            onChange={(event) => {
              onChange({ ...chosen, copies: event.target.value });
            }}
            type="number"
            value={chosen.copies}
          />
        </Field>
      )}
      {!laidOut && printer.media.length > 0 && (
        <Field label="Paper">
          <Select
            onValueChange={(media) => {
              set({ media: media ?? undefined });
            }}
            options={printer.media.map((media) => ({
              label: media.label,
              value: media.name,
            }))}
            placeholder="Default"
            value={options.media ?? null}
          />
        </Field>
      )}
      {!laidOut && (
        <Choice
          label="Layout"
          labels={ORIENTATIONS}
          offered={printer.orientations}
          onChange={(orientation) => {
            set({ orientation });
          }}
          value={options.orientation}
        />
      )}
      <Choice
        label="Two-sided"
        labels={SIDES}
        offered={printer.sides}
        onChange={(sides) => {
          set({ sides });
        }}
        value={options.sides}
      />
      <Choice
        label="Color"
        labels={COLOR_MODES}
        offered={printer.colorModes}
        onChange={(colorMode) => {
          set({ colorMode });
        }}
        value={options.colorMode}
      />
      <Choice
        label="Quality"
        labels={QUALITIES}
        offered={printer.qualities}
        onChange={(quality) => {
          set({ quality });
        }}
        value={options.quality}
      />
    </>
  );
};

/** A labeled select of the values a printer offers; none if it offers none. */
const Choice = <V extends number>({
  label,
  labels,
  offered,
  onChange,
  value,
}: {
  label: string;
  labels: Readonly<Record<V, string>>;
  offered: readonly V[];
  onChange: (value: V | undefined) => void;
  value: V | undefined;
}) =>
  offered.length > 0 && (
    <Field label={label}>
      <Select
        onValueChange={(picked) => {
          onChange(picked ?? undefined);
        }}
        options={offered.map((offer) => ({
          label: labels[offer],
          value: offer,
        }))}
        placeholder="Default"
        value={value ?? null}
      />
    </Field>
  );

/**
 * The file picker for a PDF, over `screen`, starting in the home with the
 * document's title as its name. Canceling goes back to the options.
 */
const PdfPicker = ({
  answer,
  back,
  body,
  folders,
  options,
  presence,
  screen,
}: {
  answer: (answer: PortalAnswer) => void;
  back: () => void;
  body: PrintBody;
  folders: Folders;
  options: PrintOptions;
  presence: Presence;
  screen: string | undefined;
}) => (
  <ModalFilePicker
    presence={presence}
    request={{
      accept: ["pdf"],
      acceptLabel: "Save",
      cancel: back,
      choose: ([path]) => {
        if (path === undefined) {
          throw new Error("a save chose no file");
        } else {
          answer(Answer.SaveToPdf(path, options));
        }
      },
      folders,
      home: body.home,
      mode: ChooserMode.Save,
      suggestedName: pdfName(body.title),
      title: "Save as PDF",
    }}
    screen={screen}
  />
);

const askerStyles = css({ color: "muted", fontSize: "sm", margin: 0 });

const formStyles = grid({
  columnGap: 3,
  columns: 2,
  rowGap: 4,
});

// As tall as a sheet needs, whatever the options, so the dialog holds still
// as they change.
const besideStyles = grid({
  blockSize: "min({spacing.140}, 64cqh)",
  columnGap: 5,
  gridTemplateColumns: "minmax(0, 1fr) {spacing.80}",
  gridTemplateRows: "minmax(0, 1fr)",
});

const optionsStyles = css({ minBlockSize: 0, overflowY: "auto" });

const laidOutStyles = css({
  color: "muted",
  fontSize: "sm",
  marginBlockEnd: 0,
  marginBlockStart: 4,
});

const countStyles = css({
  color: "muted",
  fontSize: "sm",
  marginInlineEnd: "auto",
});

const wideStyles = css({ gridColumn: "1 / -1" });

const destinationStyles = css({
  alignItems: "center",
  display: "inline-flex",
  gap: 2,
});

const pagesStyles = grid({
  alignItems: "end",
  columnGap: 3,
  columns: 2,
  gridColumn: "1 / -1",
});

/** What the application laid the document out for, and how to change it. */
const laidOut = ({ options, printer }: Chosen): string => {
  const paper = printer.media.find(({ name }) => name === options.media)?.label;
  const layout =
    options.orientation === undefined
      ? undefined
      : ORIENTATIONS[options.orientation];
  const settled = [paper, layout?.toLowerCase()].filter(
    (part) => part !== undefined,
  );
  return `${settled.length === 0 ? "" : `${settled.join(", ")}. `}To change the pages, paper or layout, cancel and print again.`;
};

const counted = (count: number, one: string, many: string): string =>
  `${String(count)} ${count === 1 ? one : many}`;

/** `printer` for people. */
const nameOf = (printer: Printer): string =>
  printer.description ?? printer.name;

/** Where the dialog starts: the application's printer, else the first, else a PDF. */
const startingChoice = (body: PrintBody): Chosen =>
  startOf(
    body.printers.find((listed) => listed.name === body.printer) ??
      body.printers[0] ??
      body.pdf,
  );

/** `printer` with its initial options. */
const startOf = (printer: Printer): Chosen => ({
  copies: String(printer.initial.copies),
  options: printer.initial,
  pageChoice:
    printer.initial.pages.length === 0 ? PageChoice.All : PageChoice.Custom,
  pages: printer.initial.pages
    .map(({ first, last }) =>
      first === last ? `${first}` : `${first}-${last}`,
    )
    .join(", "),
  printer,
});

/**
 * `chosen` with another `printer`: its initial options, with the copies and
 * pages the user set that it can take.
 */
const movedTo = (printer: Printer, chosen: Chosen): Chosen => {
  const before = startOf(chosen.printer);
  const { copies, pageChoice, pages } = chosen;
  const pagesSet = pageChoice !== before.pageChoice || pages !== before.pages;
  return {
    ...startOf(printer),
    ...(copies !== before.copies &&
      copiesOf(copies, printer) !== undefined && { copies }),
    ...(pagesSet && printer.pageRanges && { pageChoice, pages }),
  };
};

/** The pages chosen, or `undefined` while custom pages name none it reads. */
const pagesOf = (chosen: Chosen): readonly PageRange[] | undefined => {
  switch (chosen.pageChoice) {
    case PageChoice.All:
      return [];
    case PageChoice.Custom:
      return chosen.pages.trim() === "" ? undefined : pageRanges(chosen.pages);
  }
};

/** The options to print with, or `undefined` while copies or pages do not read. */
const readOptions = (chosen: Chosen): PrintOptions | undefined => {
  const copies = copiesOf(chosen.copies, chosen.printer);
  const pages = pagesOf(chosen);
  return copies !== undefined && pages !== undefined
    ? { ...chosen.options, copies, pages }
    : undefined;
};

/** The copies `typed`, or `undefined` for none `printer` makes. */
const copiesOf = (typed: string, printer: Printer): number | undefined => {
  const copies = Number(typed);
  return Number.isInteger(copies) && copies >= 1 && copies <= printer.copiesMax
    ? copies
    : undefined;
};

/**
 * A file name for a PDF of `title`, which may end in `.pdf` already: no
 * slashes, and `Document` when blank.
 */
const pdfName = (title: string): string => {
  const name = title.replace(/\.pdf$/i, "");
  return `${name.trim() === "" ? "Document" : name.replaceAll("/", "-")}.pdf`;
};
