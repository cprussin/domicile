import type { Domicile } from "@domicile-desktop/sdk/desktop/desktop";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { useEffect, useRef, useState } from "react";

import type { ProcessUse } from "./top";
import { cpuUse, memoryUse, networkRate, processUse, upFor } from "./top";

export type Machine = {
  cpu: number;
  /** `cpu`, oldest first. */
  history: readonly number[];
  memory: number;
  swap: number;
  network: { down: number; up: number };
  up: string;
  /** The windows' own programs. */
  programs: readonly (ProcessUse & { pid: number })[];
};

const EVERY_MS = 2000;
const HISTORY = 160;

/** What a reading keeps for the next to be measured from. */
type Reading = {
  at: number;
  files: ReadonlyMap<string, string>;
};

/** The machine's use, and that of `pids`, once two readings are in. */
export const useMachine = (pids: readonly number[]): Machine | undefined => {
  const domicile = useDomicile();
  const [machine, setMachine] = useState<Machine | undefined>(undefined);
  const last = useRef<Reading | undefined>(undefined);
  const wanted = pids.join(" ");
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const programs =
      wanted === "" ? [] : [...new Set(wanted.split(" ").map(Number))];
    const read = async () => {
      const files = await readAll(domicile, [
        ...MACHINE_FILES,
        ...programs.map(statFile),
      ]);
      if (!stopped) {
        const now = { at: performance.now(), files };
        const was = last.current;
        last.current = now;
        if (was !== undefined) {
          setMachine((before) =>
            measured(was, now, programs, before?.history ?? []),
          );
        }
        timer = setTimeout(read, EVERY_MS);
      }
    };
    // `readAll` answers with what it could read, and never fails.
    read().catch(reportError);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [domicile, wanted]);
  return machine;
};

const [STAT, MEMORY, NETWORK, UPTIME] = [
  "/proc/stat",
  "/proc/meminfo",
  "/proc/net/dev",
  "/proc/uptime",
] as const;

const MACHINE_FILES = [STAT, MEMORY, NETWORK, UPTIME];

const statFile = (pid: number): string => `/proc/${pid}/stat`;

/** Each file's text, leaving out one that is gone, as a closed app's is. */
const readAll = async (
  { files }: Pick<Domicile, "files">,
  paths: readonly string[],
): Promise<ReadonlyMap<string, string>> => {
  const texts = await Promise.all(
    paths.map(async (path) =>
      (await files.readText(path)).match<
        readonly (readonly [string, string])[]
      >({ Err: () => [], Ok: (text) => [[path, text]] }),
    ),
  );
  return new Map(texts.flat());
};

const measured = (
  was: Reading,
  now: Reading,
  pids: readonly number[],
  history: readonly number[],
): Machine => {
  const seconds = (now.at - was.at) / 1000;
  const before = (path: string) => was.files.get(path) ?? "";
  const after = (path: string) => now.files.get(path) ?? "";
  const cpu = cpuUse(before(STAT), after(STAT));
  return {
    ...memoryUse(after(MEMORY)),
    cpu,
    history: [...history, cpu].slice(-HISTORY),
    network: networkRate(before(NETWORK), after(NETWORK), seconds),
    programs: pids
      .flatMap((pid) => {
        const [first, second] = [before(statFile(pid)), after(statFile(pid))];
        return first === "" || second === ""
          ? []
          : [{ pid, ...processUse(first, second, seconds) }];
      })
      .toSorted((a, b) => b.cpu - a.cpu),
    up: upFor(after(UPTIME)),
  };
};
