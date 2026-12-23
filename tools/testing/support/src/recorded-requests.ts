// A fake service for tests: each request it gets is recorded, then answered.

/** A request as a test sees it: its name and what it named. */
export type Asked = [string, ...unknown[]];

/**
 * Records each request `ask` gets in `asked`, in order, and answers it with
 * `answer`.
 */
export const recordedRequests = <Answer>(answer: (asked: Asked) => Answer) => {
  const asked: Asked[] = [];
  const ask = (request: Asked): Promise<Answer> => {
    asked.push(request);
    return Promise.resolve(answer(request));
  };
  return { ask, asked };
};

/**
 * A bus's `NameOwnerChanged`, for a fake bus to answer that match with: a
 * watch hears its service stop and start through `change`. `heard` makes a
 * signal what the match hands over.
 */
export const nameOwners = <Heard>(
  heard: (signal: {
    body: unknown[];
    interface: string;
    member: string;
    path: string;
    sender: string;
    signature: string;
  }) => Heard,
) => {
  const { promise: started, resolve } =
    Promise.withResolvers<ReadableStreamDefaultController<Heard>>();
  const stopped = Promise.withResolvers<void>();
  const items = { canceled: false };
  Promise.all([started, stopped.promise]).then(
    ([controller]) => {
      // A canceled stream is closed already, and closing it throws.
      if (!items.canceled) {
        controller.close();
      }
    },
    () => undefined,
  );
  return {
    /** Gives `name` to `owner`, or to nobody for `""`. */
    change: async (name: string, owner: string) => {
      (await started).enqueue(
        heard({
          body: [name, "", owner],
          interface: "org.freedesktop.DBus",
          member: "NameOwnerChanged",
          path: "/org/freedesktop/DBus",
          sender: "org.freedesktop.DBus",
          signature: "sss",
        }),
      );
    },
    /** Whether `match` asks for it. */
    is: (match: { member?: string }) => match.member === "NameOwnerChanged",
    listening: {
      ended: new Promise<never>(() => undefined),
      items: new ReadableStream<Heard>({
        cancel: () => {
          items.canceled = true;
        },
        start: resolve,
      }),
      stop: () => {
        stopped.resolve();
      },
    },
  };
};
