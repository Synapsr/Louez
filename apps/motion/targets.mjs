// What `pnpm render` produces. kind: film (MP4), loop (README formats from lossless frames), still (PNG).
export const targets = {
  // « Le loueur » — the owner's film, French first.
  a30: { kind: "film", html: "a30.html", langs: ["fr", "en"] },
  // « Open source » — the developer's film, English first.
  b30: { kind: "film", html: "b30.html", langs: ["en", "fr"] },
  // README loops (silent, seamless).
  "readme-hero": {
    kind: "loop",
    html: "readme-hero.html",
    langs: ["en", "fr"],
    themes: ["light", "dark"],
    fps: 30,
  },
  "readme-selfhost": { kind: "loop", html: "readme-selfhost.html", langs: ["en", "fr"], fps: 30 },
  "readme-agents": { kind: "loop", html: "readme-agents.html", langs: ["en", "fr"], fps: 30 },
  // GitHub social preview (1280 × 640).
  "social-preview": { kind: "still", html: "social-preview.html", langs: ["en"], at: 0 },
};
