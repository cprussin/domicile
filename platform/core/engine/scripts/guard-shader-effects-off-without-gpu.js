// The shell for guard-shader-effects-off-without-gpu.sh. It registers a shader
// effect that compiles, and logs what came of it to the console, which the
// engine writes to its log:
//
//   GUARD effect registered            it would draw
//   GUARD effect refused <message>     it would not

const PLAIN = `
uniform shader content;
uniform float2 size;

half4 main(float2 p) { return content.eval(p); }
`;

export const HostShell = (_root, desktop) => {
  if (desktop === null || desktop === undefined) {
    throw new Error(
      "guard-shader-effects-off-without-gpu: no desktop was handed to Shell," +
        " so this document was not served by the forked engine",
    );
  }
  desktop.registerShaderEffect("plain", { sksl: PLAIN }).then(
    () => console.log("GUARD effect registered"),
    (error) =>
      console.log(`GUARD effect refused ${error?.name}: ${error?.message}`),
  );
};
