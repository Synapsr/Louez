// The films' clock: 100 BPM, a beat of 0.6 s, a bar of four beats (2.4 s). Times are seconds.
export const BPM = 100;
export const BEAT = 60 / BPM;
export const BAR = 4 * BEAT;

/** Seconds of `n` beats. */
export const beats = (n) => n * BEAT;
/** Seconds of `n` bars. */
export const bars = (n) => n * BAR;
/** Seconds of `n` frames at `fps`. */
export const frames = (n, fps = 60) => n / fps;
/** Seconds a line of `words` words must stay readable (sound-off rule). */
export const readHold = (words) => Math.max(0.9, 0.25 * words + 0.4);
