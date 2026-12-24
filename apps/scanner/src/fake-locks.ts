/** Web Locks for one name, which a browser has and the test page doesn't. */
export const fakeLocks = () => {
  let held = false;
  return {
    request: async (
      _name: string,
      _options: unknown,
      take: (lock: object | null) => unknown,
    ) => {
      const lock = held ? null : {};
      held = true;
      await take(lock);
    },
  } as unknown as LockManager;
};
