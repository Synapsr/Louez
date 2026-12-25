import type { ContractSignatureMode } from "@louez/types";

/**
 * The counter's reading of a reservation: which moment of its life it is in,
 * what the counter panel says and offers, and what is still open. Pure: the
 * page hands it the reservation as read, the words and the formatters; every
 * action is named by an id the page wires to its real dialog or mutation.
 */

export type CounterPhase =
  | "pending"
  | "pending-payment"
  | "confirmed-ahead"
  | "confirmed-today"
  | "confirmed-late"
  | "ongoing"
  | "ongoing-late"
  | "completed"
  | "cancelled"
  | "quote";

export type CounterPrimaryKind =
  | "accept"
  | "mark-prepared"
  | "pickup"
  | "return"
  | "give-back-deposit"
  | "release-hold"
  | "cash-balance"
  | "late-fee"
  | "generate-invoice"
  | "refund"
  | "confirm-quote";

/** What a counter button does, wired by the page. */
export type CounterActionId =
  | "see-planning"
  | "reassign-units"
  | "view-payments"
  | "view-deposit"
  | "view-late-fee"
  | "read-note"
  | "review-date-change"
  | "decline-date-change"
  | "send-signature"
  | "sign-in-store"
  | "request-payment"
  | "request-deposit"
  | "hold-card"
  | "record-deposit"
  | "record-rental"
  | "mark-prepared"
  | "start-departure-inspection"
  | "start-return-inspection"
  | "release-hold"
  | "give-back-deposit"
  | "generate-invoice"
  | "copy-link"
  | "partial-return"
  | "return-with-damage";

/** The actions a member who may not write still takes: they only read. */
export const READ_ONLY_COUNTER_ACTIONS: ReadonlySet<CounterActionId> = new Set([
  "see-planning",
  "view-payments",
  "view-deposit",
  "view-late-fee",
  "read-note",
]);

export interface CounterChoice {
  id: CounterActionId;
  label: string;
  disabledReason?: string;
}

export interface CounterPrimary {
  kind: CounterPrimaryKind;
  label: string;
  /**
   * Warning tone: the transition forces past the stock (« Accept anyway »).
   * A handover with points still open stays ink: its label counts them.
   */
  warning?: boolean;
  /** What the split chevron offers. */
  more?: CounterChoice[];
}

export type CounterPointIcon =
  | "contract"
  | "deposit"
  | "preparation"
  | "inspection"
  | "money"
  | "availability"
  | "note"
  | "hold"
  | "invoice"
  | "date"
  | "dispute"
  | "link";

export interface CounterPoint {
  id: string;
  icon: CounterPointIcon;
  label: string;
  detail?: string;
  /** The one action at the row's end. */
  action: CounterActionId;
  actionLabel: string;
  /** Its alternatives, under the button's chevron. */
  more?: CounterChoice[];
  /** Shown, not clickable: the reason as its tooltip. */
  disabledReason?: string;
  /** Said in the warning ink: what the transition would go past. */
  warning?: boolean;
  /** The store requires it before the handover (contract, inspection). */
  blocking?: boolean;
}

export interface CounterModel {
  phase: CounterPhase;
  title: string;
  subtitle: string | null;
  /** The title in the destructive ink: late. */
  late: boolean;
  primary: CounterPrimary | null;
  /** An outline action under the primary ("Hand over now", ahead of the day). */
  secondary: { kind: "pickup"; label: string } | null;
  /** A verdict where the primary would be, or under it. */
  quietNote: string | null;
  /** The quiet note says something is settled (a check), not what is left. */
  quietDone: boolean;
  pointsHeading: string;
  points: CounterPoint[];
  /** What the Cash split takes now (the rental due), or 0. */
  cashAmount: number;
}

/**
 * What the store's confirmation would find of the stock now (requests and
 * quotes): `free`, `short` lines (accepting books over them), lines that fit
 * only without the turnover `buffer`, held `units` no override passes; null
 * when the check could not run (never read as free), undefined while it loads
 * or when the reservation takes no stock check.
 */
export type CounterStock =
  | { state: "free" }
  | { state: "short"; lines: CounterStockLine[]; bufferLines: CounterStockLine[]; minutes: number }
  | { state: "buffer"; lines: CounterStockLine[]; minutes: number }
  | { state: "units"; identifiers: string[] }
  | null
  | undefined;

export interface CounterStockLine {
  label: string;
  requested: number;
  available: number;
}

export interface CounterDeposit {
  amount: number;
  collected: number;
  returned: number;
  held: number;
  stillToReturn: number;
  hasLiveHold: boolean;
  holdExpiresAt: Date | null;
  status: string | null;
  /** A hold the store asked for that Stripe never confirmed. */
  holdUnconfirmed: boolean;
}

export interface CounterMoney {
  rentalTotal: number;
  rentalPaid: number;
  rentalDue: number;
  rentalOverpaid: number;
  damageFees: number;
  /** Still owed for late returns, apart from the rental. */
  lateFeeDue: number;
  /** A rental payment by Stripe still processing: no Accept while it is. */
  hasOnlinePaymentPending: boolean;
  deposit: CounterDeposit;
}

export interface CounterActivity {
  activityType: string;
  createdAt: Date | string;
  description?: string | null;
  user?: { name?: string | null } | null;
}

export interface CounterInput {
  status: string;
  now: Date;
  startDate: Date;
  endDate: Date;
  createdAt: Date;
  updatedAt: Date;
  customerNotes: string | null;
  activity: readonly CounterActivity[];
  contractSigned: boolean;
  contractSignatureMode: ContractSignatureMode;
  preparationEnabled: boolean;
  prepared: boolean;
  /** Inspections are on and the reservation has lines that can be inspected. */
  inspectable: boolean;
  inspectionMode: "optional" | "recommended" | "required";
  hasDepartureInspection: boolean;
  hasReturnInspection: boolean;
  money: CounterMoney;
  hasCard: boolean;
  stripeConfigured: boolean;
  hasEmail: boolean;
  stock: CounterStock;
  canGenerateInvoice: boolean;
  /** The latest invoice's number, if any. */
  invoiceNumber: string | null;
  /** A return date the customer asks for, still to review. */
  dateRequest: { dateLabel: string; reason: string | null } | null;
  /** An open dispute on an online payment: refunds wait for it. */
  openDisputeAmount: number | null;
  /** Something of the ongoing rental can come back in part (two units out at least). */
  canReturnInPart: boolean;
  /** The store takes the gear to the customer: the outbound leg is a delivery. */
  delivers: boolean;
}

/** Words and formats, in the member's language and the store's time zone. */
export interface CounterFormat {
  /** `dashboard.reservations` words. */
  t: (key: string, values?: Record<string, string | number>) => string;
  money: (amount: number) => string;
  /** "Fri 11 Dec 11:00". */
  dateTime: (date: Date) => string;
  /** "Friday 11 December 2026 at 11:00": a date's full reading, on hover and for screen readers. */
  fullDateTime: (date: Date) => string;
  /** "11 Dec". */
  dateShort: (date: Date) => string;
  /** "11:00". */
  time: (date: Date) => string;
  /** "today", "tomorrow", "yesterday", or "Fri 11 Dec". */
  day: (date: Date) => string;
  /** "in 3 days", "2 hours ago". */
  relative: (date: Date) => string;
  /** "6 h", "25 min", "3 days". */
  span: (ms: number) => string;
  /** How late a return is: "25 min", "3 h", "1 day 3 h". */
  late: (ms: number) => string;
  /** Whether a date falls on the store's today. */
  isToday: (date: Date) => boolean;
  /** "3 days 4 h": a rental's length. */
  length: (start: Date, end: Date) => string;
}

const LATE_AFTER_MS = 10 * 60_000;

/** A date inside a sentence never breaks across lines ("(Mon 14 Dec)"). */
const unbroken = (text: string) => text.replace(/ /g, "\u00a0");

/** "Malo Tanguy" → "Malo T." */
export const shortName = (name: string | null | undefined) => {
  if (!name) return null;
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return parts[0] || null;
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
};

const stockDetail = (lines: readonly CounterStockLine[], t: CounterFormat["t"]) => {
  const [first] = lines;
  if (!first) return undefined;
  const values = { line: first.label, requested: first.requested, available: first.available };
  return lines.length > 1
    ? t("counter.point.stockLineMore", { ...values, more: lines.length - 1 })
    : t("counter.point.stockLine", values);
};

export const buildCounterModel = (input: CounterInput, format: CounterFormat): CounterModel => {
  const { t, money } = format;
  const { status, now, startDate: start, endDate: end, money: m } = input;
  const deposit = m.deposit;
  const contractRequired = input.contractSignatureMode === "required";
  // "optional": the contract is offered, not chased as an open point.
  const contractTracked = input.contractSignatureMode !== "optional";
  const notPrepared = input.preparationEnabled && !input.prepared;
  const inspectionOn = input.inspectable && input.inspectionMode !== "optional";
  const inspectionRequired = input.inspectionMode === "required";
  const depositSecured =
    deposit.amount <= 0 || deposit.collected >= deposit.amount || deposit.hasLiveHold;
  const noStripeHold = input.stripeConfigured ? undefined : t("counter.disabled.connectStripeHold");
  // The link goes by e-mail, by SMS or copied: a customer without an address still gets it.
  const noLink = input.stripeConfigured ? undefined : t("counter.disabled.connectStripeLink");

  const base = {
    late: false,
    primary: null as CounterPrimary | null,
    secondary: null as CounterModel["secondary"],
    quietNote: null as string | null,
    quietDone: false,
    points: [] as CounterPoint[],
    cashAmount: 0,
  };

  const dateRequestPoint = (): CounterPoint | null =>
    input.dateRequest
      ? {
          id: "date-request",
          icon: "date",
          label: t("counter.point.dateChange", { date: input.dateRequest.dateLabel }),
          detail: input.dateRequest.reason ?? undefined,
          action: "review-date-change",
          actionLabel: t("counter.action.review"),
          more: [{ id: "decline-date-change", label: t("counter.action.decline") }],
        }
      : null;
  const disputePoint = (): CounterPoint | null =>
    input.openDisputeAmount !== null
      ? {
          id: "dispute",
          icon: "dispute",
          label: t("counter.point.dispute"),
          detail: t("counter.point.disputeDetail", { amount: money(input.openDisputeAmount) }),
          action: "view-payments",
          actionLabel: t("counter.action.view"),
          warning: true,
        }
      : null;
  const leading = [dateRequestPoint(), disputePoint()].filter(
    (point): point is CounterPoint => point !== null,
  );

  // ── Request, quote: the stock check Accept would run, read ahead ─────────
  const stockPoints = (): CounterPoint[] => {
    const stock = input.stock;
    if (stock === undefined || stock?.state === "free") return [];
    if (stock === null) {
      return [
        {
          id: "stock",
          icon: "availability",
          label: t("counter.point.stockUnchecked"),
          detail: t("counter.point.stockUncheckedDetail"),
          action: "see-planning",
          actionLabel: t("counter.action.seePlanning"),
        },
      ];
    }
    if (stock.state === "short") {
      return [
        {
          id: "stock",
          icon: "availability",
          label: t("counter.point.stockShort", { count: stock.lines.length }),
          detail: stockDetail(stock.lines, t),
          action: "see-planning",
          actionLabel: t("counter.action.seePlanning"),
          warning: true,
        },
      ];
    }
    if (stock.state === "buffer") {
      return [
        {
          id: "stock",
          icon: "availability",
          label: t("counter.point.stockBuffer", { minutes: stock.minutes }),
          detail: stockDetail(stock.lines, t),
          action: "see-planning",
          actionLabel: t("counter.action.seePlanning"),
          warning: true,
        },
      ];
    }
    const [unit = "", ...others] = stock.identifiers;
    return [
      {
        id: "stock",
        icon: "availability",
        label:
          others.length > 0
            ? t("counter.point.unitTakenMore", { unit, more: others.length })
            : t("counter.point.unitTaken", { unit }),
        detail: t("counter.point.reassignBefore"),
        action: "reassign-units",
        actionLabel: t("counter.action.reassign"),
        warning: true,
      },
    ];
  };
  const acceptsAnyway = input.stock?.state === "short" || input.stock?.state === "buffer";
  const inStock = input.stock?.state === "free";

  // ── Pending ──────────────────────────────────────────────────────────────
  if (status === "pending") {
    const received = t("counter.phase.received", {
      span: format.span(now.getTime() - input.createdAt.getTime()),
    });
    const day = format.day(start);
    // Today or tomorrow: the hour; later, how far off.
    const soon = format.isToday(start) || day === format.day(new Date(now.getTime() + 86_400_000));
    const starts = soon
      ? t("counter.phase.startsAt", { day: unbroken(day), time: format.time(start) })
      : t("counter.phase.startsIn", { relative: format.relative(start), day: unbroken(day) });
    const points: CounterPoint[] = [...leading, ...stockPoints()];
    if (m.rentalPaid > 0) {
      points.push({
        id: "paid",
        icon: "money",
        label: t("counter.point.paidOnline", { amount: money(m.rentalPaid) }),
        detail: t("counter.point.refundedIfDeclined"),
        action: "view-payments",
        actionLabel: t("counter.action.view"),
      });
    }
    if (input.customerNotes) {
      points.push({
        id: "note",
        icon: "note",
        label: t("counter.point.customerQuestion"),
        detail: t("counter.point.quoted", { text: input.customerNotes }),
        action: "read-note",
        actionLabel: t("counter.action.read"),
      });
    }
    const pointsHeading = points.length > 0 ? t("counter.heading.beforeAnswer") : "";
    if (m.hasOnlinePaymentPending) {
      return {
        ...base,
        phase: "pending-payment",
        title: t("counter.phase.paymentTitle"),
        subtitle: `${received} · ${starts}`,
        quietNote: t("counter.quiet.paymentLands"),
        pointsHeading,
        points,
      };
    }
    return {
      ...base,
      phase: "pending",
      title: t("counter.phase.pendingTitle"),
      subtitle: `${received} · ${starts}`,
      primary: {
        kind: "accept",
        label: acceptsAnyway ? t("counter.primary.acceptAnyway") : t("acceptRequest"),
        warning: acceptsAnyway,
      },
      quietNote: inStock ? t("counter.quiet.inStock") : null,
      quietDone: inStock,
      pointsHeading,
      points,
    };
  }

  // ── Confirmed: before the pickup ─────────────────────────────────────────
  if (status === "confirmed") {
    const lateMs = now.getTime() - start.getTime();
    const isLate = lateMs > LATE_AFTER_MS;
    const ahead = !format.isToday(start) && !isLate;
    const points: CounterPoint[] = [...leading];

    if (contractTracked && !input.contractSigned) {
      const sendable = input.hasEmail ? undefined : t("counter.disabled.noEmail");
      points.push({
        id: "contract",
        icon: "contract",
        label: t("contract.unsignedBadge"),
        detail: ahead
          ? contractRequired
            ? t("counter.point.contractRequiredAhead")
            : t("counter.point.contractRecommendedAhead")
          : contractRequired
            ? t("counter.point.contractRequiredToday")
            : t("counter.point.contractSignWithCustomer"),
        ...(ahead && !sendable
          ? {
              action: "send-signature" as const,
              actionLabel: t("contract.sendSignatureLink"),
              more: [{ id: "sign-in-store" as const, label: t("contract.signInStore") }],
            }
          : {
              action: "sign-in-store" as const,
              actionLabel: t("contract.signInStore"),
              more: [
                {
                  id: "send-signature" as const,
                  label: t("contract.sendSignatureLink"),
                  disabledReason: sendable,
                },
              ],
            }),
        blocking: contractRequired,
      });
    }
    if (ahead && m.rentalDue > 0) {
      points.push({
        id: "due",
        icon: "money",
        label: t("counter.point.due", { amount: money(m.rentalDue) }),
        detail: t("counter.point.askBeforeDay"),
        action: "request-payment",
        actionLabel: t("payment.requestPayment"),
        disabledReason: noLink,
      });
    }
    if (deposit.amount > 0 && !depositSecured) {
      const failed = deposit.status === "failed";
      const canHold = input.hasCard && input.stripeConfigured;
      points.push(
        ahead
          ? {
              id: "deposit",
              icon: "deposit",
              label: t("counter.point.depositUnsecured", { amount: money(deposit.amount) }),
              detail: failed ? t("counter.point.holdFailedAhead") : t("counter.point.askBeforeDay"),
              // A card on file is held; without one, the customer gets a deposit link.
              ...(canHold
                ? { action: "hold-card" as const, actionLabel: t("counter.action.holdCard") }
                : {
                    action: "request-deposit" as const,
                    actionLabel: t("counter.action.requestDeposit"),
                    disabledReason: noStripeHold ?? noLink,
                  }),
            }
          : {
              id: "deposit",
              icon: "deposit",
              label: t("counter.point.depositUnsecured", { amount: money(deposit.amount) }),
              detail: failed
                ? t("counter.point.holdFailedToday")
                : t("counter.point.takeAtCounter"),
              action: "record-deposit",
              actionLabel: t("counter.action.recordDeposit"),
              more: canHold
                ? [{ id: "hold-card", label: t("counter.action.holdCard") }]
                : undefined,
            },
      );
    }
    if (deposit.holdUnconfirmed) {
      points.push({
        id: "hold-unconfirmed",
        icon: "hold",
        label: t("counter.point.holdUnconfirmed"),
        detail: t("counter.point.holdUnconfirmedDetail"),
        action: "view-deposit",
        actionLabel: t("counter.action.check"),
        warning: true,
      });
    }
    // Ahead, "Mark prepared" is the primary: the point would say it twice.
    if (notPrepared && !ahead) {
      points.push({
        id: "preparation",
        icon: "preparation",
        label: t("preparation.notPrepared"),
        detail: t("counter.point.getReady"),
        action: "mark-prepared",
        actionLabel: t("counter.action.markReady"),
      });
    }
    if (inspectionOn && !input.hasDepartureInspection) {
      points.push({
        id: "inspection",
        icon: "inspection",
        label: t("counter.point.departureInspection"),
        detail: inspectionRequired ? t("counter.point.required") : t("counter.point.recommended"),
        action: "start-departure-inspection",
        actionLabel: t("counter.action.start"),
        blocking: inspectionRequired,
      });
    }

    if (ahead) {
      return {
        ...base,
        phase: "confirmed-ahead",
        // How far off: the date is the sentence's, under the number.
        title: t(input.delivers ? "counter.phase.deliveryIn" : "counter.phase.pickupIn", {
          relative: format.relative(start),
        }),
        subtitle: null,
        primary: notPrepared
          ? { kind: "mark-prepared", label: t("counter.primary.markPrepared") }
          : null,
        secondary: { kind: "pickup", label: t("counter.primary.handOverNow") },
        pointsHeading:
          points.length > 0
            ? t("counter.heading.beforeDay", { count: points.length })
            : t("counter.heading.readyForDay"),
        points,
      };
    }

    // On the day the balance is the Cash split, not a point; the button counts it.
    const open = points.length + (m.rentalDue > 0 ? 1 : 0);
    return {
      ...base,
      phase: isLate ? "confirmed-late" : "confirmed-today",
      // How late or how soon; the date is the sentence's. A delivery is the store's to make.
      title: isLate
        ? t(input.delivers ? "counter.phase.deliveryLate" : "counter.phase.customerLate", {
            span: format.span(lateMs),
          })
        : t(input.delivers ? "counter.phase.deliveryIn" : "counter.phase.pickupIn", {
            relative: format.relative(start),
          }),
      subtitle: null,
      late: isLate,
      // One wording wherever it shows (panel, menu, phone bar): "Hand over", as "Hand over now".
      primary: {
        kind: "pickup",
        label:
          open > 0
            ? t("counter.primary.handOverOpen", { count: open })
            : t("counter.primary.handOver"),
      },
      pointsHeading:
        points.length > 0
          ? t("counter.heading.beforePickup", { count: points.length })
          : t("counter.heading.readyToHandOver"),
      points,
      cashAmount: m.rentalDue,
    };
  }

  // ── Ongoing: the gear is out ─────────────────────────────────────────────
  if (status === "ongoing") {
    const lateMs = now.getTime() - end.getTime();
    const isLate = lateMs > LATE_AFTER_MS;
    const points: CounterPoint[] = [...leading];
    if (inspectionOn && !input.hasReturnInspection) {
      points.push({
        id: "inspection",
        icon: "inspection",
        label: t("counter.point.returnInspection"),
        detail: t("counter.point.whenBack"),
        action: "start-return-inspection",
        actionLabel: t("counter.action.start"),
        blocking: inspectionRequired,
      });
    }
    if (deposit.hasLiveHold && deposit.holdExpiresAt && deposit.holdExpiresAt < end) {
      points.push({
        id: "hold",
        icon: "hold",
        label: t("counter.point.holdExpires"),
        detail: t("counter.point.expiresOn", { date: format.dateShort(deposit.holdExpiresAt) }),
        action: "view-deposit",
        actionLabel: t("counter.action.view"),
        warning: true,
      });
    }
    if (deposit.held > 0) {
      points.push({
        id: "deposit-back",
        icon: "deposit",
        label: t("counter.point.depositToGiveBackOngoing", { amount: money(deposit.held) }),
        detail: t("counter.point.afterReturn"),
        action: "view-deposit",
        actionLabel: t("counter.action.view"),
      });
    }
    return {
      ...base,
      phase: isLate ? "ongoing-late" : "ongoing",
      title: isLate
        ? t("counter.phase.lateBy", { span: format.late(lateMs) })
        : t("counter.phase.backIn", { relative: format.relative(end) }),
      subtitle: null,
      late: isLate,
      primary: {
        kind: "return",
        label: t("counter.primary.confirmReturn"),
        more: [
          {
            id: "partial-return",
            label: t("partialReturn.action"),
            disabledReason: input.canReturnInPart ? undefined : t("counter.disabled.nothingInPart"),
          },
          { id: "return-with-damage", label: t("counter.primary.returnWithDamage") },
        ],
      },
      pointsHeading:
        points.length > 0
          ? t("counter.heading.beforeReturn", { count: points.length })
          : t("counter.heading.nothingOpen"),
      points,
      cashAmount: m.rentalDue,
    };
  }

  // ── Completed: the first thing left becomes the primary ──────────────────
  if (status === "completed") {
    const returnedEvent = input.activity.find((event) => event.activityType === "returned");
    const by = shortName(returnedEvent?.user?.name);
    const candidates: Array<CounterPrimary & { point: CounterPoint }> = [];
    // Before the deposit goes back or its hold is released: they may pay for it.
    if (m.lateFeeDue > 0) {
      candidates.push({
        kind: "late-fee",
        label: t("lateFee.collect"),
        point: {
          id: "late-fee",
          icon: "money",
          label: t("lateFee.remaining", { amount: money(m.lateFeeDue) }),
          action: "view-late-fee",
          actionLabel: t("payment.record"),
        },
      });
    }
    if (deposit.stillToReturn > 0) {
      candidates.push({
        kind: "give-back-deposit",
        label: t("counter.primary.giveBackDeposit", { amount: money(deposit.stillToReturn) }),
        point: {
          id: "deposit",
          icon: "deposit",
          label: t("counter.point.depositToGiveBack", { amount: money(deposit.stillToReturn) }),
          action: "give-back-deposit",
          actionLabel: t("counter.action.giveBack"),
        },
      });
    }
    if (deposit.hasLiveHold) {
      candidates.push({
        kind: "release-hold",
        label: t("counter.primary.releaseHold"),
        point: {
          id: "hold",
          icon: "hold",
          label: t("counter.point.holdLive", { amount: money(deposit.amount) }),
          action: "release-hold",
          actionLabel: t("counter.action.release"),
        },
      });
    }
    if (m.rentalDue > 0) {
      candidates.push({
        kind: "cash-balance",
        label: t("counter.primary.cash", { amount: money(m.rentalDue) }),
        point: {
          id: "due",
          icon: "money",
          label: t("counter.point.stillDue", { amount: money(m.rentalDue) }),
          action: "record-rental",
          actionLabel: t("payment.record"),
        },
      });
    }
    if (input.canGenerateInvoice) {
      candidates.push({
        kind: "generate-invoice",
        label: t("invoiceDocuments.generate"),
        point: {
          id: "invoice",
          icon: "invoice",
          label: t("counter.point.noInvoice"),
          detail: t("counter.point.paidAmount", { amount: money(m.rentalPaid) }),
          action: "generate-invoice",
          actionLabel: t("counter.action.generate"),
        },
      });
    }
    const [first, ...rest] = candidates;
    return {
      ...base,
      phase: "completed",
      // Who took it back; when is the sentence's.
      title: by ? t("counter.phase.returnedByName", { name: by }) : t("counter.phase.returned"),
      subtitle:
        candidates.length > 0
          ? t("counter.phase.leftToClose", { count: candidates.length })
          : input.invoiceNumber
            ? t("counter.phase.invoiced", { number: input.invoiceNumber })
            : t("counter.phase.closed"),
      primary: first ? { kind: first.kind, label: first.label } : null,
      quietNote: first ? null : t("counter.quiet.allSettled"),
      quietDone: !first,
      pointsHeading: rest.length > 0 || leading.length > 0 ? t("counter.heading.leftToClose") : "",
      points: [...leading, ...rest.map((candidate) => candidate.point)],
    };
  }

  // ── Quote ────────────────────────────────────────────────────────────────
  if (status === "quote") {
    return {
      ...base,
      phase: "quote",
      title: t("counter.phase.quoteSent", { date: format.dateShort(input.createdAt) }),
      subtitle: t("counter.phase.quoteWaiting"),
      primary: {
        kind: "confirm-quote",
        label: acceptsAnyway ? t("counter.primary.acceptAnyway") : t("quoteCard.confirm"),
        warning: acceptsAnyway,
      },
      quietNote: inStock ? t("counter.quiet.inStock") : null,
      quietDone: inStock,
      pointsHeading: t("counter.heading.quote"),
      points: [
        ...leading,
        ...stockPoints(),
        {
          id: "copy",
          icon: "link",
          label: t("counter.point.quoteLink"),
          detail: t("counter.point.sendAgain"),
          action: "copy-link",
          actionLabel: t("counter.action.copyLink"),
        },
      ],
    };
  }

  // ── Cancelled, rejected, declined ────────────────────────────────────────
  const cancelEvent = input.activity.find(
    (event) =>
      event.activityType === "cancelled" ||
      event.activityType === "rejected" ||
      event.activityType === "quote_declined",
  );
  const cancelledAt = cancelEvent ? new Date(cancelEvent.createdAt) : input.updatedAt;
  const by = shortName(cancelEvent?.user?.name);
  const verb =
    status === "rejected" ? "rejected" : status === "declined" ? "declined" : "cancelled";
  const kept = Math.max(0, m.rentalPaid);
  const points: CounterPoint[] = [...leading];
  if (deposit.hasLiveHold) {
    points.push({
      id: "hold",
      icon: "hold",
      label: t("counter.point.holdLive", { amount: money(deposit.amount) }),
      action: "release-hold",
      actionLabel: t("counter.action.release"),
    });
  }
  if (deposit.stillToReturn > 0) {
    points.push({
      id: "deposit",
      icon: "deposit",
      label: t("counter.point.depositToGiveBack", { amount: money(deposit.stillToReturn) }),
      action: "give-back-deposit",
      actionLabel: t("counter.action.giveBack"),
    });
  }
  const date = format.dateShort(cancelledAt);
  return {
    ...base,
    phase: "cancelled",
    title: by
      ? t(`counter.phase.${verb}By`, { date, name: by })
      : t(`counter.phase.${verb}`, { date }),
    subtitle: cancelEvent?.description || (by ? null : t("counter.phase.byCustomerOrAuto")),
    primary:
      kept > 0
        ? { kind: "refund", label: t("counter.primary.refund", { amount: money(kept) }) }
        : null,
    quietNote: kept > 0 || points.length > 0 ? null : t("counter.quiet.nothingToRefund"),
    pointsHeading: points.length > 0 ? t("counter.heading.leftToSettle") : "",
    points,
  };
};
