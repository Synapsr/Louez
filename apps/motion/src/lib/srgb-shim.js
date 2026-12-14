// The Matière runtime asks WebGL for a display-p3 drawing buffer. Headless capture reads those
// values as sRGB and the sky comes out washed out, so the buffer is kept in sRGB (no change to
// the vendored runtime). Imported before the runtime, so it runs before any context exists.
const descriptor = Object.getOwnPropertyDescriptor(
  WebGL2RenderingContext.prototype,
  "drawingBufferColorSpace",
);
if (descriptor?.set) {
  Object.defineProperty(WebGL2RenderingContext.prototype, "drawingBufferColorSpace", {
    configurable: true,
    get: descriptor.get,
    set() {
      descriptor.set.call(this, "srgb");
    },
  });
}
