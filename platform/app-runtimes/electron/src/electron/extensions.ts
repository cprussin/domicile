// Electron's `session.extensions`, for an app whose session never has one:
// Domicile keeps browser extensions out of Electron apps.

/** Electron's `Extensions`, always empty. */
export const EXTENSIONS = {
  getAllExtensions: (): never[] => [],
  getExtension: (_id: string) => null,
  loadExtension: (path: string, _options?: unknown): Promise<never> =>
    Promise.reject(
      new Error(
        `${path} wasn't loaded: Domicile runs no browser extensions in Electron apps`,
      ),
    ),
  removeExtension: (_id: string) => undefined,
};
