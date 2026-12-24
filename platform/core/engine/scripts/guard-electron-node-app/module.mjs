// What guard-electron-node.sh's preload imports: import() from Node's code,
// and import.meta in a module of Node's, are Node's to answer, not the page's.
export const here = import.meta.url;
