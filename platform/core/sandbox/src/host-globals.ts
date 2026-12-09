// The sandbox's one hand-off of host power: the host's globals, read by name
// for the compartments' endowments (endowments.ts), which check each one a
// policy names and hand on only those that reach nothing as they are. The
// security gate lets no other file of the sandbox hand host power on, and
// holds this file and the ones it hands that power to (run-graph.ts,
// endowments.ts) for a signature.

/** The start compartment's globals by `names`, as they are now. */
export const globalsNamed = (
  names: readonly string[],
): Record<string, unknown> =>
  Object.fromEntries(
    names.map((name) => [name, Reflect.get(globalThis, name)]),
  );
