// The desk's notifications, and which of them are popped up now.

import type { Notification } from "@domicile-desktop/sdk/notification";
import { useDomicile } from "@domicile-desktop/sdk-react/domicile-provider";
import { useWatch } from "@domicile-desktop/sdk-react/use-watch";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/** How long one stays up when its app does not say. */
const SHOWN_MS = 6000;

export type Notices = {
  /** Every one not cleared, oldest first. */
  all: readonly Notification[];
  /** Those popped up now, oldest first. */
  popped: readonly Notification[];
  /** Stop popping one up, and keep it in {@link Notices.all}. */
  putAway: (id: number) => void;
};

const NONE: readonly Notification[] = [];

export const useNotices = (): Notices => {
  const { notifications } = useDomicile();
  const listed = useWatch(notifications, "change", () => notifications.list);
  const all = listed ?? NONE;
  // By `keyOf`, so one its app replaces is a new one.
  const [popped, setPopped] = useState<readonly string[]>([]);
  const known = useRef<ReadonlySet<string> | undefined>(undefined);

  useEffect(() => {
    if (listed !== undefined) {
      const was = known.current;
      known.current = new Set(listed.map(keyOf));
      if (was !== undefined) {
        const arrived = listed.map(keyOf).filter((key) => !was.has(key));
        if (arrived.length > 0) {
          setPopped((up) => [...up, ...arrived]);
        }
      }
    }
  }, [listed]);

  const lower = useCallback((key: string) => {
    setPopped((up) => up.filter((other) => other !== key));
  }, []);

  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    for (const notice of all) {
      const key = keyOf(notice);
      if (popped.includes(key) && !stays(notice) && !timers.current.has(key)) {
        timers.current.set(
          key,
          setTimeout(() => {
            timers.current.delete(key);
            lower(key);
          }, notice.timeoutMs ?? SHOWN_MS),
        );
      }
    }
  }, [all, lower, popped]);
  useEffect(() => {
    const running = timers.current;
    return () => {
      for (const timer of running.values()) {
        clearTimeout(timer);
      }
      running.clear();
    };
  }, []);

  return useMemo(
    () => ({
      all,
      popped: all.filter((notice) => popped.includes(keyOf(notice))),
      putAway: (id) => {
        setPopped((up) => up.filter((key) => !key.startsWith(`${id}:`)));
      },
    }),
    [all, popped],
  );
};

const keyOf = ({ id, time }: Notification): string => `${id}:${time}`;

const stays = ({ timeoutMs, urgency }: Notification): boolean =>
  timeoutMs === 0 || urgency === "critical";
