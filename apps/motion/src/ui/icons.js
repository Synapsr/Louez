// Lucide glyphs (ISC, the set the app uses for UI icons), inlined at build time.
import { fromHTML } from "../lib/dom.js";
import arrowRight from "lucide-static/icons/arrow-right.svg";
import arrowUp from "lucide-static/icons/arrow-up.svg";
import bell from "lucide-static/icons/bell.svg";
import calendar from "lucide-static/icons/calendar.svg";
import calendarCheck from "lucide-static/icons/calendar-check.svg";
import camera from "lucide-static/icons/camera.svg";
import check from "lucide-static/icons/check.svg";
import chevronRight from "lucide-static/icons/chevron-right.svg";
import circleCheck from "lucide-static/icons/circle-check.svg";
import clock from "lucide-static/icons/clock.svg";
import creditCard from "lucide-static/icons/credit-card.svg";
import fileText from "lucide-static/icons/file-text.svg";
import globe from "lucide-static/icons/globe.svg";
import lock from "lucide-static/icons/lock.svg";
import minus from "lucide-static/icons/minus.svg";
import packageIcon from "lucide-static/icons/package.svg";
import penLine from "lucide-static/icons/pen-line.svg";
import plus from "lucide-static/icons/plus.svg";
import search from "lucide-static/icons/search.svg";
import shieldCheck from "lucide-static/icons/shield-check.svg";
import signature from "lucide-static/icons/signature.svg";
import sparkles from "lucide-static/icons/sparkles.svg";
import store from "lucide-static/icons/store.svg";
import terminal from "lucide-static/icons/terminal.svg";
import user from "lucide-static/icons/user.svg";
import x from "lucide-static/icons/x.svg";
import timerIcon from "lucide-static/icons/timer.svg";
import circleXIcon from "lucide-static/icons/circle-x.svg";
import loaderIcon from "lucide-static/icons/loader.svg";
import phoneIcon from "lucide-static/icons/phone.svg";
import truckIcon from "lucide-static/icons/truck.svg";
import imageIcon from "lucide-static/icons/image.svg";
import sendIcon from "lucide-static/icons/send.svg";
import receiptIcon from "lucide-static/icons/receipt.svg";
import euroIcon from "lucide-static/icons/euro.svg";
import keyRoundIcon from "lucide-static/icons/key-round.svg";
import serverIcon from "lucide-static/icons/server.svg";
import databaseIcon from "lucide-static/icons/database.svg";
import botIcon from "lucide-static/icons/bot.svg";
import codeIcon from "lucide-static/icons/code.svg";
import bracesIcon from "lucide-static/icons/braces.svg";
import copyIcon from "lucide-static/icons/copy.svg";
import externalLinkIcon from "lucide-static/icons/external-link.svg";
import mapPinIcon from "lucide-static/icons/map-pin.svg";
import smartphoneIcon from "lucide-static/icons/smartphone.svg";
import handCoinsIcon from "lucide-static/icons/hand-coins.svg";
import boxIcon from "lucide-static/icons/box.svg";
import houseIcon from "lucide-static/icons/house.svg";
import usersIcon from "lucide-static/icons/users.svg";
import settingsIcon from "lucide-static/icons/settings.svg";
import layersIcon from "lucide-static/icons/layers.svg";
import gitBranchIcon from "lucide-static/icons/git-branch.svg";
import cpuIcon from "lucide-static/icons/cpu.svg";
import shieldIcon from "lucide-static/icons/shield.svg";
import walletIcon from "lucide-static/icons/wallet.svg";
import clipboardCheckIcon from "lucide-static/icons/clipboard-check.svg";
import scanLineIcon from "lucide-static/icons/scan-line.svg";
import refreshCwIcon from "lucide-static/icons/refresh-cw.svg";
import downloadIcon from "lucide-static/icons/download.svg";
import playIcon from "lucide-static/icons/play.svg";
import mailIcon from "lucide-static/icons/mail.svg";
import messageSquareIcon from "lucide-static/icons/message-square.svg";
import languagesIcon from "lucide-static/icons/languages.svg";
import chevronsUpDownIcon from "lucide-static/icons/chevrons-up-down.svg";
import ellipsisIcon from "lucide-static/icons/ellipsis.svg";
import arrowLeftIcon from "lucide-static/icons/arrow-left.svg";
import infoIcon from "lucide-static/icons/info.svg";
import triangleAlertIcon from "lucide-static/icons/triangle-alert.svg";
import sunIcon from "lucide-static/icons/sun.svg";
import moonIcon from "lucide-static/icons/moon.svg";
import plugIcon from "lucide-static/icons/plug.svg";
import linkIcon from "lucide-static/icons/link.svg";
import calendarDaysIcon from "lucide-static/icons/calendar-days.svg";
import calendarRangeIcon from "lucide-static/icons/calendar-range.svg";
import hourglassIcon from "lucide-static/icons/hourglass.svg";
import printerIcon from "lucide-static/icons/printer.svg";
import megaphoneIcon from "lucide-static/icons/megaphone.svg";
import chartColumnIcon from "lucide-static/icons/chart-column.svg";
import briefcaseIcon from "lucide-static/icons/briefcase.svg";
import panelLeftIcon from "lucide-static/icons/panel-left.svg";
import chevronDownIcon from "lucide-static/icons/chevron-down.svg";
import giftIcon from "lucide-static/icons/gift.svg";
import circleHelpIcon from "lucide-static/icons/circle-help.svg";
import listIcon from "lucide-static/icons/list.svg";
import chartNoAxesGanttIcon from "lucide-static/icons/chart-no-axes-gantt.svg";
import squareArrowOutUpRightIcon from "lucide-static/icons/square-arrow-out-up-right.svg";
import archiveIcon from "lucide-static/icons/archive.svg";
import calendarArrowDownIcon from "lucide-static/icons/calendar-arrow-down.svg";
import circleCheckBigIcon from "lucide-static/icons/circle-check-big.svg";
import checkCheckIcon from "lucide-static/icons/check-check.svg";
import pauseIcon from "lucide-static/icons/pause.svg";
import arrowUpRightIcon from "lucide-static/icons/arrow-up-right.svg";
import arrowDownLeftIcon from "lucide-static/icons/arrow-down-left.svg";
import filePenLineIcon from "lucide-static/icons/file-pen-line.svg";
import shoppingBagIcon from "lucide-static/icons/shopping-bag.svg";
import chevronLeftIcon from "lucide-static/icons/chevron-left.svg";
import imagePlusIcon from "lucide-static/icons/image-plus.svg";
import circleAlertIcon from "lucide-static/icons/circle-alert.svg";
import wrenchIcon from "lucide-static/icons/wrench.svg";
import fileSignatureIcon from "lucide-static/icons/file-signature.svg";

const ICONS = {
  "arrow-right": arrowRight,
  "arrow-up": arrowUp,
  bell,
  calendar,
  "calendar-check": calendarCheck,
  camera,
  check,
  "chevron-right": chevronRight,
  "circle-check": circleCheck,
  clock,
  "credit-card": creditCard,
  "file-text": fileText,
  globe,
  lock,
  minus,
  package: packageIcon,
  "pen-line": penLine,
  plus,
  search,
  "shield-check": shieldCheck,
  signature,
  sparkles,
  store,
  terminal,
  user,
  x,
  "file-signature": fileSignatureIcon,
  "arrow-up-right": arrowUpRightIcon,
  "arrow-down-left": arrowDownLeftIcon,
  "file-pen-line": filePenLineIcon,
  "shopping-bag": shoppingBagIcon,
  "chevron-left": chevronLeftIcon,
  "image-plus": imagePlusIcon,
  "circle-alert": circleAlertIcon,
  wrench: wrenchIcon,
  megaphone: megaphoneIcon,
  "chart-column": chartColumnIcon,
  briefcase: briefcaseIcon,
  "panel-left": panelLeftIcon,
  "chevron-down": chevronDownIcon,
  gift: giftIcon,
  "circle-help": circleHelpIcon,
  list: listIcon,
  "chart-no-axes-gantt": chartNoAxesGanttIcon,
  "square-arrow-out-up-right": squareArrowOutUpRightIcon,
  archive: archiveIcon,
  "calendar-arrow-down": calendarArrowDownIcon,
  "circle-check-big": circleCheckBigIcon,
  "check-check": checkCheckIcon,
  pause: pauseIcon,
  timer: timerIcon,
  "circle-x": circleXIcon,
  loader: loaderIcon,
  phone: phoneIcon,
  truck: truckIcon,
  image: imageIcon,
  send: sendIcon,
  receipt: receiptIcon,
  euro: euroIcon,
  "key-round": keyRoundIcon,
  server: serverIcon,
  database: databaseIcon,
  bot: botIcon,
  code: codeIcon,
  braces: bracesIcon,
  copy: copyIcon,
  "external-link": externalLinkIcon,
  "map-pin": mapPinIcon,
  smartphone: smartphoneIcon,
  "hand-coins": handCoinsIcon,
  box: boxIcon,
  house: houseIcon,
  users: usersIcon,
  settings: settingsIcon,
  layers: layersIcon,
  "git-branch": gitBranchIcon,
  cpu: cpuIcon,
  shield: shieldIcon,
  wallet: walletIcon,
  "clipboard-check": clipboardCheckIcon,
  "scan-line": scanLineIcon,
  "refresh-cw": refreshCwIcon,
  download: downloadIcon,
  play: playIcon,
  mail: mailIcon,
  "message-square": messageSquareIcon,
  languages: languagesIcon,
  "chevrons-up-down": chevronsUpDownIcon,
  ellipsis: ellipsisIcon,
  "arrow-left": arrowLeftIcon,
  info: infoIcon,
  "triangle-alert": triangleAlertIcon,
  sun: sunIcon,
  moon: moonIcon,
  plug: plugIcon,
  link: linkIcon,
  "calendar-days": calendarDaysIcon,
  "calendar-range": calendarRangeIcon,
  hourglass: hourglassIcon,
  printer: printerIcon,
};

/** A Lucide icon at `size` px; `stroke` in the icon's own units (Lucide's 2, as in the app). */
export function icon(name, size = 16, { stroke = 2, className = "" } = {}) {
  const markup = ICONS[name];
  if (!markup) throw new Error(`Unknown icon ${name}`);
  const el = fromHTML(markup.replace(/<!--.*?-->/s, ""));
  el.setAttribute("width", size);
  el.setAttribute("height", size);
  el.setAttribute("stroke-width", String(stroke));
  el.setAttribute("aria-hidden", "true");
  el.setAttribute("class", `icon ${className}`.trim());
  return el;
}
