// The DA's motion curves, registered once as GSAP eases.
//   lagon   — « almost everything »: arrivals, hovers, validations (UI at product speed)
//   glide   — panels that travel
//   settle  — Graphical's large surfaces (dialogs, drawers, toasts)
//   welcome — the app's welcome overlay, the reference moment of light (headlines)
//   camera  — slow camera and hero reveals (expo-like, no overshoot)
//   hero    — the iris, camera landings
//   expo    — word and line reveals
//   cam     — camera travel (in-out quart)
//   odo     — slot rolls
//   exit    — exits
const CURVES = {
  lagon: "0.2,0.8,0.2,1",
  glide: "0.65,0,0.35,1",
  settle: "0.16,1,0.3,1",
  welcome: "0.19,1,0.22,1",
  camera: "0.22,1,0.36,1",
  hero: "0,0,0.3,1",
  expo: "0.16,1,0.3,1",
  cam: "0.76,0,0.24,1",
  odo: "0.19,1,0.22,1",
  exit: "0.32,0,0.67,0",
};

let registered = false;
export function registerEases() {
  if (registered) return;
  const { gsap, CustomEase, MotionPathPlugin } = window;
  gsap.registerPlugin(CustomEase);
  if (MotionPathPlugin) gsap.registerPlugin(MotionPathPlugin);
  for (const [name, curve] of Object.entries(CURVES)) CustomEase.create(name, curve);
  registered = true;
}
