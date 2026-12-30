import { type Ciel, CIELS } from "@/lib/matieres/ciels";

/**
 * The skies drift through their loop in 58 s, not the studio's 36 s: about 38 % slower, calmer
 * behind a form. The runtime moves along the loop in proportion to its length, so the loop stays
 * seamless and its frames stay the same.
 */
export const LOGIN_SKY_LOOP_SECONDS = 58;

/**
 * The sign-in sky's matter: a softer grain than the other skies' (20 %, not 32 %), over a poster
 * blurred a little (8 px) wherever the still shows, so it reads as soft as the moving sky. The
 * live canvas is never blurred (globals.css, `--sky-poster-blur`).
 */
export const LOGIN_SKY_MATTER = "[--sky-grain:0.2] [--sky-poster-blur:8px]";

/**
 * The skies the right panel of /login, /signup and /change-password can wear (a live Ciel): every
 * Ciel of the studio but Braise, whose orange, pale blue and blue read as another brand's.
 */
const LOGIN_SKY_NAMES = (Object.keys(CIELS) as Ciel[]).filter((ciel) => ciel !== "braise");

export type LoginSky = (typeof LOGIN_SKY_NAMES)[number];

/**
 * A sky drawn at random for each visit. On the server, so the server HTML (its still) and the
 * hydrated panel wear the same one.
 */
export const pickLoginSky = (): LoginSky =>
  LOGIN_SKY_NAMES[Math.floor(Math.random() * LOGIN_SKY_NAMES.length)] ?? "violet";
