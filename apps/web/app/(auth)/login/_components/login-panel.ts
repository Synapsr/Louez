import { type Ciel, CIELS, cielMatter } from "@/lib/matieres/ciels";

/**
 * The skies drift through their loop in 58 s, not the studio's 36 s: about 38 % slower, calmer
 * behind a form. The runtime moves along the loop in proportion to its length, so the loop stays
 * seamless and its frames stay the same.
 */
const SKY_LOOP_SECONDS = 58;

/**
 * The skies the right panel of /login and /signup can wear (Matière, live): every Ciel of the
 * studio but Braise, whose orange, pale blue and blue read as another brand's.
 */
const LOGIN_SKY_NAMES = (Object.keys(CIELS) as Ciel[]).filter((ciel) => ciel !== "braise");

export type LoginSky = (typeof LOGIN_SKY_NAMES)[number];

/** Each sky's settings, built once so the panel keeps its identity across renders. */
export const LOGIN_SKIES = Object.fromEntries(
  LOGIN_SKY_NAMES.map((ciel) => [ciel, cielMatter(ciel, { loop: SKY_LOOP_SECONDS })]),
) as Record<LoginSky, ReturnType<typeof cielMatter>>;

/**
 * A sky drawn at random for each visit. On the server, so the server HTML (its poster) and the
 * hydrated panel wear the same one.
 */
export const pickLoginSky = (): LoginSky =>
  LOGIN_SKY_NAMES[Math.floor(Math.random() * LOGIN_SKY_NAMES.length)] ?? "violet";
