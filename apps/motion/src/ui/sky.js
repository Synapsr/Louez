// A Ciel as the app draws it: `.sky.sky-ciel-<name>` (veil + grain from the app's CSS) with the
// live canvas underneath, or the shipped still (cheap, for loops and stills).
import { h } from "../lib/dom.js";
import { mountSky, skyClass } from "../lib/sky.js";

/**
 * Returns { el, mount } — `el` is the sky surface (position it yourself); call `mount(clip)` once
 * it is in the document (the runtime measures it). `veil` is a CSS colour over the sky.
 */
export function skySurface(
  name,
  { live = true, veil, grain, radius = 0, className = "", ...options } = {},
) {
  const host = h("div.sky-host");
  const el = h(
    `div.sky.${skyClass(name)}`,
    {
      class: className,
      style: {
        position: "absolute",
        overflow: "hidden",
        borderRadius: radius,
        "--sky-veil": veil,
        "--sky-grain": grain,
      },
    },
    host,
  );
  let mounted = null;
  const mount = (clip) => {
    if (!live || mounted) return mounted;
    mounted = mountSky(host, name, { clip, ...options });
    return mounted;
  };
  return { el, host, mount };
}
