// README loop R3 « API, MCP & agents » (from the B30 film): 1600 × 900, 30 fps, 9.6 s, silent,
// seamless. The dashboard's Accept, a REST call and an MCP tool are three doors to one procedure;
// a click sends a pulse through it. Then through the MCP door an agent asks for an overbooking,
// the procedure stops at APPROVAL_REQUIRED, the owner approves in Louez, and the loop pulls back
// to the diagram of frame 0. Frames here are the loop's own 30 fps frames.
import { h } from "../lib/dom.js";
import { typingSchedule } from "../lib/motion.js";
import { createFilm } from "../lib/film.js";
import { currentLang } from "../lib/i18n.js";
import { STATES, button } from "../ui/kit.js";
import { wordmark } from "../ui/brand.js";
import { icon } from "../ui/icons.js";
import { AGENT_NAME, COPY } from "./b30-copy.js";
import {
  INK,
  at,
  dur,
  place,
  rectIn,
  typeAt,
  caretLife,
  pressAt,
  fadeInAt,
  blockCaret,
  terminalWindow,
  pointer,
  arc,
} from "./readme-selfhost.js";

/** The node's centre: the diagram is laid out around it (B4's offsets, recomposed for 1600). */
const NODE_Y = 436;
const NODE = { x: 940, w: 476, h: 72 };
const BUS_X = 840;
const DOOR_X = 160;
const MONO28 = 0.6 * 28;

/** The procedure's answer, every key of statusChangeOutput (contracts/reservations.ts,
 * contracts/links.ts) but `id`; the two lists and the link elided, never invented. */
const OUTPUT = [
  `{ "number": "R2612-4817",`,
  `  "from": "pending",`,
  `  "to": "confirmed",`,
  `  "warnings": […],`,
  `  "messagesNotSent": […],`,
  `  "links": { "dashboard": "…" } }`,
];

export function readmeAgents(root) {
  const film = createFilm(root, { night: true, lang: currentLang("en") });
  const { tl, lang } = film;
  const t = (copy) => film.t(copy);
  const fr = lang === "fr";
  const g = window.gsap;
  root.classList.add("rl");

  film.whenReady(() => {
    const diagram = film.layer("rl-diagram");
    const front = film.layer("rl-front");
    const cursor = pointer();
    film.layer("rl-top", cursor);

    buildDiagram();
    buildAgent();
    buildApproval();
    film.finish();

    // ------------------------------------------------------------ the three doors (frame 0)
    function buildDiagram() {
      const y = (offset) => NODE_Y + offset;
      const label = (text, x, top) => place(h("div.rl-label", text), x, top);
      const code = (html, x, top) => {
        const el = place(h("div.rl-code.mono"), x, top);
        el.innerHTML = html;
        return el;
      };

      // Door 1: the dashboard's Accept, at door size (the app's 36 px button at × 2).
      const tokenIn = button(t(COPY.accept), { variant: "default", iconStart: "circle-check" });
      const token = place(
        h("div.rl-accept", h("div", { style: { zoom: "2" } }, tokenIn)),
        DOOR_X,
        y(-210),
      );
      diagram.append(label(t(COPY.doors.dashboard), DOOR_X, y(-254)), token);
      // Door 2: REST (always labelled beta). Door 3: MCP, with its registry name.
      diagram.append(
        label(t(COPY.doors.rest), DOOR_X, y(-72)),
        code(`<b>POST</b> /api/v1/reservations/{id}/status`, DOOR_X, y(-28)),
        code(`{ "status": "confirmed" }`, DOOR_X, y(16)),
      );
      diagram.append(
        label(t(COPY.doors.mcp), DOOR_X, y(118)),
        place(h("div.rl-tag.mono", "io.github.Synapsr/louez"), DOOR_X + 260, y(124)),
        code("reservations_update_status", DOOR_X, y(162)),
        code(`{ "id": "…", "status": "confirmed" }`, DOOR_X, y(206)),
      );
      // The one procedure.
      const node = place(
        h("div.rl-node.mono", "reservations.updateStatus"),
        NODE.x,
        y(-36),
        NODE.w,
        NODE.h,
      );
      diagram.append(label(t(COPY.doors.node), NODE.x, y(-72)), node);

      // Wires: leaders to the bus, then a curve into the node; the output link under it.
      const tokenRect = rectIn(token, root);
      const linkX = NODE.x + NODE.w / 2;
      const into = (x, yy) =>
        `M${x} ${yy}H${BUS_X}C${BUS_X + 58} ${yy} ${NODE.x - 52} ${NODE_Y} ${NODE.x} ${NODE_Y}`;
      const wires = h("svg.layer.rl-wires", {
        width: "1600",
        height: "900",
        viewBox: "0 0 1600 900",
      });
      const wire1 = h("path", {
        d: into(tokenRect.x + tokenRect.w, tokenRect.cy),
        class: "rl-hair",
      });
      const wire2 = h("path", { d: into(DOOR_X + 37 * MONO28, y(-8)), class: "rl-hair" });
      const wire3 = h("path", { d: into(DOOR_X + 26 * MONO28, y(182)), class: "rl-hair" });
      const link = h("path", { d: `M${linkX} ${y(36)}V${y(76)}`, class: "rl-hair" });
      const pulse = h("path", { d: wire1.getAttribute("d"), class: "rl-pulse" });
      const pulseDown = h("path", { d: link.getAttribute("d"), class: "rl-pulse" });
      wires.append(wire1, wire2, wire3, link, pulse, pulseDown);
      diagram.prepend(wires);

      // The output slot, empty at frame 0: the badge (× 2.4) and the answer.
      const s = STATES.confirmed;
      const badge = place(
        h(
          "div.rl-badge",
          h(
            "div",
            { style: { zoom: "2.4", display: "flex" } },
            h(
              "span.ui-badge.rl-badge-pill",
              h("span.ui-badge-dot", { style: { background: s.dotDark } }),
              h("span.ui-badge-label", t(s)),
            ),
          ),
        ),
        NODE.x,
        y(80),
      );
      const json = place(
        h(
          "div.rl-json.mono",
          OUTPUT.map((line) => h("div.rl-json-line", line)),
        ),
        NODE.x,
        y(156),
      );
      diagram.append(badge, json);

      // Every value a tween will touch, set at frame 0 to what the last frame leaves.
      g.set(diagram, {
        opacity: 1,
        scale: 1,
        filter: "blur(0px)",
        transformOrigin: `${DOOR_X + 13 * MONO28}px ${y(182)}px`,
      });
      g.set(token, { scale: 1, transformOrigin: "50% 50%" });
      g.set(wire1, { stroke: "rgba(243, 241, 237, 0.3)" });
      g.set(node, { boxShadow: "0 0 0 1px rgba(255, 255, 255, 0.3)" });
      g.set([badge, json, pulse, pulseDown], { opacity: 0 });

      // The cursor arcs to Accept and clicks; a pulse runs to the procedure; the answer comes.
      const target = { x: tokenRect.x + tokenRect.w / 2 + 6, y: tokenRect.cy + 6 };
      const start = { x: 1260, y: 860 };
      g.set(cursor, { x: start.x, y: start.y, opacity: 0, scale: 1 });
      tl.to(cursor, { opacity: 1, duration: dur(3), ease: "lagon" }, at(15));
      tl.to(
        cursor,
        {
          motionPath: { path: arc(start, target, -0.18), type: "cubic" },
          duration: dur(12),
          ease: "glide",
        },
        at(15),
      );
      pressAt(tl, token, 30);
      tl.to(cursor, { scale: 0.92, duration: dur(3), ease: "lagon" }, at(30));
      tl.to(cursor, { scale: 1, duration: dur(4), ease: "lagon" }, at(33));
      tl.to(cursor, { opacity: 0, duration: dur(6), ease: "lagon" }, at(62));

      pulse.setAttribute("pathLength", "1");
      pulse.style.strokeDasharray = "0.07 2";
      tl.set(pulse, { opacity: 1 }, at(31));
      tl.fromTo(
        pulse,
        { strokeDashoffset: 0.07 },
        { strokeDashoffset: -1, duration: dur(12), ease: "none", immediateRender: false },
        at(31),
      );
      tl.set(pulse, { opacity: 0 }, at(43));
      tl.to(wire1, { stroke: "rgba(243, 241, 237, 0.6)", duration: dur(12), ease: "none" }, at(31));
      tl.to(
        node,
        { boxShadow: "0 0 0 1px rgba(255, 255, 255, 0.7)", duration: dur(4), ease: "lagon" },
        at(41),
      );
      tl.to(
        node,
        { boxShadow: "0 0 0 1px rgba(255, 255, 255, 0.3)", duration: dur(5), ease: "lagon" },
        at(45),
      );
      pulseDown.setAttribute("pathLength", "1");
      pulseDown.style.strokeDasharray = "0.5 2";
      tl.set(pulseDown, { opacity: 1 }, at(43));
      tl.fromTo(
        pulseDown,
        { strokeDashoffset: 0.5 },
        { strokeDashoffset: -1, duration: dur(4), ease: "none", immediateRender: false },
        at(43),
      );
      tl.set(pulseDown, { opacity: 0 }, at(47));
      tl.fromTo(
        badge,
        { opacity: 0, y: 6 },
        { opacity: 1, y: 0, duration: dur(6), ease: "lagon", immediateRender: false },
        at(44),
      );
      tl.set(json, { opacity: 1 }, at(49));
      Array.from(json.children).forEach((line, i) => {
        g.set(line, { clipPath: "inset(0 100% 0 0)" });
        tl.fromTo(
          line,
          { clipPath: "inset(0 100% 0 0)" },
          { clipPath: "inset(0 0% 0 0)", duration: dur(8), ease: "expo", immediateRender: false },
          at(49 + i),
        );
      });

      // Push-through door 3 into the agent's terminal (f84–105), back out at f267–282.
      tl.to(diagram, { scale: 3.2, duration: dur(21), ease: "cam" }, at(84));
      tl.to(diagram, { filter: "blur(6px)", duration: dur(9), ease: "lagon" }, at(96));
      tl.to(diagram, { opacity: 0, duration: dur(5), ease: "none" }, at(96));
      // While hidden, the wire forgets the pulse.
      tl.set(wire1, { stroke: "rgba(243, 241, 237, 0.3)" }, at(120));
      tl.to(diagram, { scale: 1, duration: dur(15), ease: "cam" }, at(267));
      tl.to(diagram, { filter: "blur(0px)", duration: dur(9), ease: "lagon" }, at(267));
      tl.to(diagram, { opacity: 1, duration: dur(6), ease: "none" }, at(269));
      tl.to([badge, json], { opacity: 0, duration: dur(10), ease: "exit" }, at(267));
    }

    // ---------------------------------------------------------------- the agent's terminal
    function buildAgent() {
      const w = terminalWindow({ x: 100, y: 226, width: 1400, height: 448 });
      w.el.classList.add("rl-term--agent");
      front.append(w.el);
      const muted = (text) => h("span.rl-muted", text);

      // 1. The plain request, typed by the person at the agent.
      const typed = h("span");
      const caret = blockCaret();
      w.line(muted("> "), typed, caret);
      const request = t(COPY.request);
      const begin = fr ? 103 : 105;
      const end = fr ? 130 : 129;
      // Natural typing at the film's pace (B5: 1 character every 60th of a second), in half frames.
      const frames = typingSchedule(request, 2 * begin, {
        perChar: 1,
        jitter: false,
        afterSpace: 1,
        afterComma: 4,
        endBy: 2 * end,
      }).map((v) => Math.floor(v / 2));
      typeAt(tl, typed, request, frames);
      g.set(caret, { opacity: 0 });
      caretLife(tl, caret, [[93, 138, "solid"]]);
      w.line();
      // 3–5. The agent's tool call and the answer it gets.
      const r3 = w.line(
        h("span.rl-tooldot"),
        muted("louez · "),
        h("span.rl-strong", "reservations_update_status"),
      );
      const r4 = w.line(muted(`  { "id": "…", "status": "confirmed", "allowOverbooking": true }`));
      const pause = h("span.rl-pause", h("i"), h("i"));
      const code = h("span.rl-strong.rl-code600", "APPROVAL_REQUIRED");
      const r5 = w.line(pause, code);
      w.line();
      // 7. Once approved, the agent's retry lands.
      const done = h("svg.rl-done", {
        width: "24",
        height: "24",
        viewBox: "0 0 24 24",
        html: `<path d="M5 12.5l4.2 4.2L19 7" pathLength="1"/>`,
      });
      const r7rest = [h("span", " #R2612-5203  "), muted("pending → "), h("span", "confirmed")];
      const r7 = w.line(done, ...r7rest);

      fadeInAt(tl, r3, 135, 6, { x: -8 });
      fadeInAt(tl, r4, 138, 6);
      g.set(r5, { opacity: 0 });
      tl.set(r5, { opacity: 1 }, at(144));
      tl.fromTo(
        pause.children,
        { scaleY: 0 },
        { scaleY: 1, duration: dur(4), ease: "lagon", stagger: dur(1), immediateRender: false },
        at(144),
      );
      fadeInAt(tl, code, 144, 4);
      g.set(r7, { opacity: 0 });
      tl.set(r7, { opacity: 1 }, at(252));
      const donePath = done.querySelector("path");
      donePath.style.strokeDasharray = "1";
      donePath.style.strokeDashoffset = "1";
      tl.fromTo(
        donePath,
        { strokeDashoffset: 1 },
        { strokeDashoffset: 0, duration: dur(5), ease: "lagon", immediateRender: false },
        at(252),
      );
      r7rest.forEach((el) => fadeInAt(tl, el, 252, 5));

      // In through door 3, out the same way at the end.
      g.set(w.el, { opacity: 0, scale: 1.25, transformOrigin: "50% 50%" });
      tl.fromTo(
        w.el,
        { opacity: 0, scale: 1.25 },
        { opacity: 1, scale: 1, duration: dur(12), ease: "expo", immediateRender: false },
        at(93),
      );
      tl.to(w.el, { scale: 0.96, opacity: 0.3, duration: dur(12), ease: "lagon" }, at(150));
      tl.to(w.el, { scale: 1, opacity: 1, duration: dur(12), ease: "lagon" }, at(243));
      tl.to(w.el, { scale: 1.25, opacity: 0, duration: dur(9), ease: "exit" }, at(267));
    }

    // ------------------------------------------------- the approval page: the owner decides
    function buildApproval() {
      const a = COPY.approval;
      const check = h(
        "span.rl-check",
        h("svg", {
          width: "16",
          height: "16",
          viewBox: "0 0 16 16",
          html: `<path d="M3.5 8.4l2.9 2.9 6.1-6.3" pathLength="1"/>`,
        }),
      );
      const approve = h("span.rl-btn.rl-btn--ink", t(a.approve));
      const page = h(
        "div.rl-page",
        h("div.rl-page-addr.mono", "localhost:3000/handoffs/…"),
        h("div.rl-page-mark", wordmark(21)),
        h(
          "div.rl-page-card",
          h("h2.rl-page-title", t(a.title)),
          h(
            "p.rl-page-prov",
            t({ en: a.provenance.en(AGENT_NAME.en), fr: a.provenance.fr(AGENT_NAME.fr) }),
          ),
          h(
            "ul.rl-page-facts",
            t(a.facts).map((f) => h("li", f)),
          ),
          h("p.rl-page-trust", t(a.trust)),
          h("div.rl-page-alert", icon("triangle-alert", 16), h("span", t(a.alert))),
          h("div.rl-page-disclosure", icon("chevron-right", 14), h("span", t(a.details))),
          h("div.rl-page-disclosure", icon("chevron-right", 14), h("span", t(a.note))),
          h("label.rl-page-ack", check, h("span", t(a.acknowledge))),
          h("div.rl-page-actions", h("span.rl-btn.rl-btn--outline", t(a.refuse)), approve),
        ),
      );
      const width = 512 * 1.4;
      const panel = place(h("div.rl-panel", page), 800 - width / 2, 20, width, 900);
      front.append(panel);
      // Where the checkbox and Approve sit once the panel is up (measured at rest, then hidden).
      const ck = rectIn(check, root);
      const ap = rectIn(approve, root);
      g.set(panel, { y: 1000, opacity: 0 });
      g.set(approve, { opacity: 0.6 });
      tl.set(panel, { opacity: 1 }, at(149));
      tl.to(panel, { y: 0, duration: dur(12), ease: "lagon" }, at(150));

      // Read first (f162–216), then the cursor ticks the box and approves.
      const from = { x: 400, y: 880 };
      const ckAt = { x: ck.cx, y: ck.cy };
      const apAt = { x: ap.cx, y: ap.cy };
      tl.set(cursor, { x: from.x, y: from.y, scale: 1 }, at(212));
      tl.to(cursor, { opacity: 1, duration: dur(4), ease: "lagon" }, at(212));
      tl.to(
        cursor,
        {
          motionPath: { path: arc(from, ckAt, -0.18), type: "cubic" },
          duration: dur(11),
          ease: "glide",
        },
        at(215),
      );
      tl.to(cursor, { scale: 0.92, duration: dur(3), ease: "lagon" }, at(228));
      tl.to(cursor, { scale: 1, duration: dur(3), ease: "lagon" }, at(231));
      tl.to(
        check,
        { backgroundColor: INK, borderColor: INK, duration: dur(3), ease: "lagon" },
        at(228),
      );
      const ckPath = check.querySelector("path");
      ckPath.style.strokeDasharray = "1";
      ckPath.style.strokeDashoffset = "1";
      tl.fromTo(
        ckPath,
        { strokeDashoffset: 1 },
        { strokeDashoffset: 0, duration: dur(6), ease: "lagon", immediateRender: false },
        at(228),
      );
      tl.to(approve, { opacity: 1, duration: dur(4), ease: "lagon" }, at(228));
      tl.to(
        cursor,
        {
          motionPath: { path: arc(ckAt, apAt, 0.18), type: "cubic" },
          duration: dur(8),
          ease: "glide",
        },
        at(230),
      );
      pressAt(tl, approve, 240);
      tl.to(cursor, { scale: 0.92, duration: dur(3), ease: "lagon" }, at(240));
      tl.to(cursor, { scale: 1, opacity: 0, duration: dur(6), ease: "lagon" }, at(243));

      // The page drops away; hidden for good once off screen.
      tl.to(panel, { y: 1000, duration: dur(12), ease: "exit" }, at(243));
      tl.set(panel, { opacity: 0 }, at(256));
    }
  });
}
