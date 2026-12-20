/**
 * Color utility functions for contrast detection and accessibility
 */

import { prefersLightForeground } from "@/lib/theme/util.store-theme";

/**
 * Black or white text for a hex background, by the storefront's own rule
 * (`prefersLightForeground`: white whenever it reaches 3.0:1), so an e-mail's
 * button, a PDF and the editor's sketch show the colours the customers see on
 * the store. A colour that isn't a hex gets white.
 *
 * @param hexColor - A hex color string (with or without #)
 * @returns 'black' or 'white'
 */
export function getContrastColor(hexColor: string): "black" | "white" {
  const hex = hexColor.replace("#", "");
  // Shorthand hex (#FFF -> #FFFFFF)
  const fullHex =
    hex.length === 3
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex;
  return prefersLightForeground(`#${fullHex}`) === false ? "black" : "white";
}

/**
 * Returns the hex color code for the contrast color
 * @param hexColor - A hex color string (with or without #)
 * @returns '#000000' or '#ffffff'
 */
export function getContrastColorHex(hexColor: string): "#000000" | "#ffffff" {
  return getContrastColor(hexColor) === "black" ? "#000000" : "#ffffff";
}
