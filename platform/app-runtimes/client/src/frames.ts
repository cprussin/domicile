// The framing of the programs app modules spawn, such as
// `domicile-app-host`, on their stdin and stdout: each message is a 4-byte
// little-endian length, then that many bytes of UTF-8 JSON.

/** The bytes of the length before each message. */
const LENGTH_BYTES = 4;

/** `message` as one frame. */
export const encodeFrame = (message: unknown): Uint8Array => {
  const body = new TextEncoder().encode(JSON.stringify(message));
  const frame = new Uint8Array(LENGTH_BYTES + body.length);
  new DataView(frame.buffer).setUint32(0, body.length, true);
  frame.set(body, LENGTH_BYTES);
  return frame;
};

/**
 * A decoder for a stream of frames that arrive in chunks of any size. Each
 * call takes the next chunk and returns the messages it completed, parsed
 * from JSON.
 */
export const frameDecoder = () => {
  // Joined only once a whole message is in them: joining on each chunk would
  // copy the start of a large message hundreds of times.
  let chunks: Uint8Array[] = [];
  let held = 0;
  let wanted = LENGTH_BYTES;
  return (chunk: Uint8Array): unknown[] => {
    chunks.push(chunk);
    held += chunk.length;
    const messages: unknown[] = [];
    if (held >= wanted) {
      let rest = joined(chunks, held);
      wanted = wantedOf(rest);
      while (rest.length >= wanted) {
        const body = rest.subarray(LENGTH_BYTES, wanted);
        messages.push(JSON.parse(new TextDecoder().decode(body)));
        rest = rest.subarray(wanted);
        wanted = wantedOf(rest);
      }
      chunks = [rest.slice()];
      held = rest.length;
    }
    return messages;
  };
};

/** The bytes to have before more of what starts `bytes` can be read. */
const wantedOf = (bytes: Uint8Array): number =>
  bytes.length < LENGTH_BYTES
    ? LENGTH_BYTES
    : LENGTH_BYTES +
      new DataView(bytes.buffer, bytes.byteOffset, LENGTH_BYTES).getUint32(
        0,
        true,
      );

const joined = (chunks: readonly Uint8Array[], length: number): Uint8Array => {
  const all = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
};
