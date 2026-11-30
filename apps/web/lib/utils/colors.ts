/**
 * Color utility functions for contrast detection and accessibility
 */

/** WCAG 2.x relative luminance of an sRGB channel (0–255). */
const linearChannel = (value: number): number => {
  const channel = value / 255
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4)
}

/**
 * Picks black or white text for a hex background: whichever gives the
 * higher WCAG contrast ratio, from the colour's relative luminance.
 *
 * The former YIQ threshold (0.55, tuned to "favour white") kept white on
 * green, pink, orange, red and cyan buttons at 2.4 to 3.8:1, under the
 * 4.5:1 AA minimum; the ratio comparison never goes below 4.5:1 for black
 * or white text.
 *
 * @param hexColor - A hex color string (with or without #)
 * @returns 'black' or 'white' for optimal text contrast
 */
export function getContrastColor(hexColor: string): 'black' | 'white' {
  // Remove # if present and handle shorthand hex
  const hex = hexColor.replace('#', '')

  // Handle shorthand hex (e.g., #FFF -> #FFFFFF)
  const fullHex = hex.length === 3
    ? hex.split('').map(c => c + c).join('')
    : hex

  const r = parseInt(fullHex.slice(0, 2), 16)
  const g = parseInt(fullHex.slice(2, 4), 16)
  const b = parseInt(fullHex.slice(4, 6), 16)

  const luminance = 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b)

  // WCAG contrast of black (L = 0) and white (L = 1) text on this colour.
  const contrastWithBlack = (luminance + 0.05) / 0.05
  const contrastWithWhite = 1.05 / (luminance + 0.05)

  return contrastWithBlack > contrastWithWhite ? 'black' : 'white'
}

/**
 * Returns the hex color code for the contrast color
 * @param hexColor - A hex color string (with or without #)
 * @returns '#000000' or '#ffffff'
 */
export function getContrastColorHex(hexColor: string): '#000000' | '#ffffff' {
  return getContrastColor(hexColor) === 'black' ? '#000000' : '#ffffff'
}
