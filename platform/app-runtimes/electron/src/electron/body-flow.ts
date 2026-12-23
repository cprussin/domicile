// How a streamed answer to a page's request goes to the engine: no faster than
// the page takes it, and no longer than the page wants it.

/** The most the engine holds that the page has not taken, give or take a piece. */
export const MOST_UNTAKEN = 1024 * 1024;

export type BodyFlow = ReturnType<typeof createBodyFlow>;

/** One answer's flow, told what the engine says of the request. */
export const createBodyFlow = () => {
  const { promise: canceled, resolve: cancel } = Promise.withResolvers<void>();
  let untaken = 0;
  let wanted = true;
  let wake: (() => void) | undefined;

  return {
    /** The page wants no more. */
    cancel: () => {
      wanted = false;
      cancel();
      wake?.();
    },
    /**
     * Hands `body` to `send` in pieces until it ends or the page leaves, which
     * cancels it. Throws as `body` does.
     */
    pour: async (
      body: ReadableStream<Uint8Array>,
      send: (piece: Buffer) => void,
    ) => {
      const reader = body.getReader();
      const stop = () => {
        reader.cancel().catch(() => {
          // The app's own clean-up failed, and its page is gone: nobody to tell.
        });
      };
      void canceled.then(stop);
      try {
        while (wanted) {
          const { done, value } = await reader.read();
          if (done || !wanted) {
            return;
          }
          // Whatever Buffer takes: Node lets a body hold strings too.
          const piece = Buffer.from(value);
          send(piece);
          untaken += piece.byteLength;
          while (wanted && untaken >= MOST_UNTAKEN) {
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
          }
        }
      } finally {
        // Nothing to stop once the body has ended.
        stop();
      }
    },
    /** The page took `bytes`. */
    taken: (bytes: number) => {
      untaken -= bytes;
      wake?.();
    },
  };
};
