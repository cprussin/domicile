// The `scanimage` command that sets the scanner as it is set now, for a
// script.

import type { ScannerOption } from "./scanner-service";

/** The command for `device`, with each option that can be set and its value. */
export const scanCommand = (
  device: string,
  options: readonly ScannerOption[],
): string =>
  [
    "scanimage",
    "-d",
    quoted(device),
    ...options.filter(isSaid).map(argument),
    "--format=png",
    "-o",
    "scan.png",
  ].join(" ");

/** A list such as a gamma table is too long to say. */
const isSaid = ({ active, kind, length, settable, value }: ScannerOption) =>
  active &&
  settable &&
  value !== undefined &&
  (length === 1 || kind === "text") &&
  kind !== "button";

/** `scanimage` names the area `-l -t -x -y`, by its corner and size. */
const argument = (
  { name, value }: ScannerOption,
  _index: number,
  said: readonly ScannerOption[],
): string => {
  const position = (of: string) => {
    const other = said.find((option) => option.name === of)?.value;
    return other?.type === "numbers" ? (other.values[0] ?? 0) : 0;
  };
  switch (name) {
    case "tl-x": {
      return `-l ${rounded(position("tl-x"))}`;
    }
    case "tl-y": {
      return `-t ${rounded(position("tl-y"))}`;
    }
    case "br-x": {
      return `-x ${rounded(position("br-x") - position("tl-x"))}`;
    }
    case "br-y": {
      return `-y ${rounded(position("br-y") - position("tl-y"))}`;
    }
    default: {
      return quoted(`--${name}=${worded(value)}`);
    }
  }
};

const worded = (value: ScannerOption["value"]): string => {
  switch (value?.type) {
    case "switch": {
      return value.on ? "yes" : "no";
    }
    case "text": {
      return value.text;
    }
    case "numbers": {
      return value.values.map(rounded).join(",");
    }
    case undefined: {
      return "";
    }
  }
};

const rounded = (number: number): string =>
  String(Math.round(number * 1000) / 1000);

/** `text` as one word of a shell command. */
const quoted = (text: string): string =>
  /^[\w./:,=-]+$/u.test(text) ? text : `'${text.replaceAll("'", `'\\''`)}'`;
