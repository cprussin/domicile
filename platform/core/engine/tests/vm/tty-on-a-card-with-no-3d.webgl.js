// A shell that draws WebGL and logs what drew it.
export const HostShell = () => {
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  gl?.clear(gl.COLOR_BUFFER_BIT);
  gl?.finish();
  // biome-ignore lint/suspicious/noConsole: the test reads it from the engine's log
  console.log(`DREW ${info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)}`);
};
