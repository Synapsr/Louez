"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarCheck,
  CalendarClock,
  CalendarSearch,
  Check,
  ChevronRight,
  CircleCheck,
  CircleX,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileSignature,
  FileText,
  Link2,
  MessageSquareQuote,
  PackageCheck,
  ReceiptText,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Wallet,
} from "lucide-react";

import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
  Spinner,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { Kbd } from "@louez/ui/components/kbd";
import { cn } from "@louez/utils";

import { LateFeeEstimate } from "./late-fee-estimate";
import { useReservationPage } from "./reservation-page-context";
import { StatusCover } from "./status-cover";
import { SplitAction, WARNING_TONE } from "./split-action";
import {
  READ_ONLY_COUNTER_ACTIONS,
  type CounterActionId,
  type CounterPhase,
  type CounterPoint,
  type CounterPointIcon,
  type CounterPrimaryKind,
} from "./util.reservation-counter";

const PHASE_ICON: Record<CounterPhase, ReactNode> = {
  pending: <Clock />,
  "pending-payment": <Spinner />,
  "confirmed-ahead": <CalendarCheck />,
  "confirmed-today": <CalendarCheck />,
  "confirmed-late": <CalendarCheck />,
  ongoing: <Timer />,
  "ongoing-late": <Timer />,
  completed: <CircleCheck />,
  cancelled: <CircleX />,
  quote: <FileText />,
};

const POINT_ICON: Record<CounterPointIcon, ReactNode> = {
  contract: <FileSignature />,
  deposit: <ShieldCheck />,
  preparation: <PackageCheck />,
  inspection: <ClipboardCheck />,
  money: <Wallet />,
  availability: <CalendarSearch />,
  note: <MessageSquareQuote />,
  hold: <CreditCard />,
  invoice: <ReceiptText />,
  date: <CalendarClock />,
  dispute: <ShieldAlert />,
  link: <Link2 />,
};

const PRIMARY_ICON: Record<CounterPrimaryKind, ReactNode> = {
  accept: <Check data-slot="icon" />,
  "mark-prepared": <PackageCheck data-slot="icon" />,
  pickup: <ArrowUpRight data-slot="icon" />,
  return: <ArrowDownLeft data-slot="icon" />,
  "give-back-deposit": <ShieldCheck data-slot="icon" />,
  "release-hold": <CreditCard data-slot="icon" />,
  "cash-balance": <Wallet data-slot="icon" />,
  "late-fee": <Wallet data-slot="icon" />,
  "generate-invoice": <ReceiptText data-slot="icon" />,
  refund: <RotateCcw data-slot="icon" />,
  "confirm-quote": <Check data-slot="icon" />,
};

/** The `data-attr` each transition carries (PostHog: `reservation-detail.<name>`). */
const PRIMARY_ATTR: Record<CounterPrimaryKind, string> = {
  accept: "counter-accept",
  "mark-prepared": "counter-mark-prepared",
  pickup: "counter-mark-picked-up",
  return: "counter-confirm-return",
  "give-back-deposit": "counter-give-back-deposit",
  "release-hold": "counter-release-hold",
  "cash-balance": "counter-cash-balance",
  "late-fee": "counter-late-fee",
  "generate-invoice": "counter-generate-invoice",
  refund: "counter-refund",
  "confirm-quote": "counter-confirm-quote",
};

/** A hairline between two blocks of the panel, at the panel's inset. */
const Block = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div
    className={cn(
      "edge-t-s border-border py-xl first:edge-t-none first:pt-zero last:pb-zero",
      className,
    )}
  >
    {children}
  </div>
);

// ── The transition ───────────────────────────────────────────────────────────

export const PrimaryTransition = ({
  size = "lg",
  className,
  inBar = false,
  without = [],
  onBeforeMain,
}: {
  size?: "lg" | "default";
  className?: string;
  /** In the phone's bottom bar: the bar's own corners and touch height, no key (no keyboard). */
  inBar?: boolean;
  /** Choices another button beside it already offers (the bar's partial return). */
  without?: readonly CounterActionId[];
  /** Runs before the transition itself, on the main half only (the bar's analytics). */
  onBeforeMain?: () => void;
}) => {
  const t = useTranslations("dashboard.reservations");
  const { model, runPrimary, run, primaryPending, shortcuts, readOnly } = useReservationPage();
  const { primary } = model;
  if (!primary) return null;
  return (
    <SplitAction
      dataAttr={inBar ? `${PRIMARY_ATTR[primary.kind]}-bar` : PRIMARY_ATTR[primary.kind]}
      onMain={() => {
        onBeforeMain?.();
        runPrimary();
      }}
      more={primary.more
        ?.filter((choice) => !without.includes(choice.id))
        .map((choice) => ({ ...choice, onSelect: () => run(choice.id) }))}
      moreLabel={t("counter.primary.moreFor", { action: primary.label })}
      size={size}
      touch={inBar ? "lg" : undefined}
      disabled={readOnly}
      isPending={primaryPending}
      groupClassName={cn("w-full", className)}
      mainClassName="min-w-0 flex-1"
      shape={inBar ? "corner-full in-[.theme-lagon]:corner-full" : undefined}
      // The card's label starts at the start; the phone bar keeps it centred.
      className={cn(primary.warning && WARNING_TONE, !inBar && "justify-start")}
    >
      {inBar ? (
        <>
          {PRIMARY_ICON[primary.kind]}
          <span className="truncate">{primary.label}</span>
        </>
      ) : (
        <>
          {/* The label at the start, its icon after it; room kept on its right
              for the key, so a long one never runs under it. */}
          <span className="flex min-w-0 items-center gap-m pe-[calc(var(--space-xl)+var(--space-l))] pointer-coarse:pe-zero">
            <span className="truncate">{primary.label}</span>
            {PRIMARY_ICON[primary.kind]}
          </span>
          <Kbd
            // A key cap on the filled button, at its end, inset as much as from
            // its top: its label's ink, faint, as on the save bar.
            className={cn(
              "absolute inset-y-0 end-[calc(var(--space-m)+var(--space-xxs))] my-auto h-fit pointer-coarse:hidden",
              primary.warning
                ? "border-warning-foreground/20 bg-warning-foreground/10 text-warning-foreground/80"
                : "border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground/80",
            )}
          >
            {shortcuts.transition}
          </Kbd>
        </>
      )}
    </SplitAction>
  );
};

// ── Money ────────────────────────────────────────────────────────────────────

type Tone = "warning" | "success" | "muted" | "destructive";

/** One fact of the money list; a button only when it leads somewhere (full-row hover). */
const MoneyRow = ({
  label,
  value,
  detail,
  tone,
  detailTone,
  onClick,
  strong,
  dataAttr,
  ...rest
}: {
  label: ReactNode;
  value: ReactNode;
  detail?: ReactNode;
  tone?: Tone;
  detailTone?: Tone;
  onClick?: () => void;
  strong?: boolean;
  dataAttr: string;
  "data-reservation-deposit"?: boolean;
}) => {
  const content = (
    <>
      <span className="flex min-w-0 flex-col items-start text-start">
        <span className={cn("text-body-m", strong ? "font-medium" : "text-muted-foreground")}>
          {label}
        </span>
        {detail ? (
          <span
            className={cn(
              "truncate text-body-s text-muted-foreground",
              detailTone === "warning" && "text-warning",
              detailTone === "destructive" && "text-destructive",
              detailTone === "success" && "text-success",
            )}
          >
            {detail}
          </span>
        ) : null}
      </span>
      <span className="ms-auto flex shrink-0 items-center gap-xxs">
        <span
          className={cn(
            "text-body-m whitespace-nowrap tabular-nums",
            strong && "font-heavy",
            tone === "warning" && "text-warning",
            tone === "success" && "text-success",
            tone === "muted" && "text-muted-foreground",
            tone === "destructive" && "text-destructive",
          )}
        >
          {value}
        </span>
        {onClick ? (
          <ChevronRight aria-hidden className="size-3.5 text-muted-foreground" />
        ) : (
          <span className="w-3.5" />
        )}
      </span>
    </>
  );
  if (!onClick) {
    return (
      <div {...rest} className="-mx-s flex items-center gap-m px-s py-xs">
        {content}
      </div>
    );
  }
  return (
    <button
      {...rest}
      type="button"
      data-attr={`reservation-detail.${dataAttr}`}
      onClick={onClick}
      className="-mx-s flex w-[calc(100%+var(--space-s)*2)] items-center gap-m corner-s px-s py-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      {content}
    </button>
  );
};

const useDepositWords = (): { value: string; detail: string; tone?: Tone; detailTone?: Tone } => {
  const t = useTranslations("dashboard.reservations");
  const { figures, reservation, format } = useReservationPage();
  const deposit = figures.deposit;
  const status: string = reservation.status;
  const closed = status === "completed" || status === "cancelled" || status === "rejected";
  const money = format.money;
  if (deposit.amount <= 0)
    return { value: t("counter.money.none"), detail: t("counter.money.noDeposit"), tone: "muted" };
  if (deposit.hasLiveHold) {
    return {
      value: money(deposit.amount),
      detail: deposit.holdExpiresAt
        ? t("counter.money.holdExpires", { relative: format.relative(deposit.holdExpiresAt) })
        : t("counter.money.cardHold"),
      tone: "success",
    };
  }
  if (deposit.stillToReturn > 0) {
    // The store's deadline to give it back, when it keeps one.
    const followUp = reservation.depositReturn as
      | { status: "due" | "overdue" | "settled"; dueAt: string | Date; daysOverdue: number }
      | null
      | undefined;
    if (followUp && followUp.status !== "settled") {
      return {
        value: money(deposit.stillToReturn),
        detail:
          followUp.status === "overdue"
            ? `${t("counter.money.toGiveBack")} · ${t("depositReturn.status.overdue", { days: followUp.daysOverdue })}`
            : t("counter.money.toGiveBackBy", { date: format.dateShort(new Date(followUp.dueAt)) }),
        tone: "warning",
        detailTone: followUp.status === "overdue" ? "destructive" : undefined,
      };
    }
    return {
      value: money(deposit.stillToReturn),
      detail: closed
        ? t("counter.money.toGiveBack")
        : t("counter.money.held", { amount: money(deposit.held) }),
      tone: closed ? "warning" : undefined,
    };
  }
  if (deposit.returned > 0)
    return { value: money(deposit.amount), detail: t("counter.money.givenBack"), tone: "muted" };
  if (deposit.status === "released")
    return { value: money(deposit.amount), detail: t("counter.money.holdReleased"), tone: "muted" };
  if (deposit.status === "captured")
    return { value: money(deposit.amount), detail: t("counter.money.captured"), tone: "warning" };
  if (status === "pending" || status === "quote" || closed)
    return { value: money(deposit.amount), detail: t("counter.money.takenAtPickup") };
  return {
    value: money(deposit.amount),
    detail:
      deposit.status === "failed"
        ? t("counter.money.notSecuredFailed")
        : t("counter.money.notSecured"),
    tone: "warning",
  };
};

const MoneyBlock = ({ phone = false }: { phone?: boolean }) => {
  const t = useTranslations("dashboard.reservations");
  const {
    figures: m,
    reservation,
    model,
    format,
    canWrite,
    readOnly,
    invoiceNumber,
    shortcuts,
    stripeConfigured,
    recordPayment,
    requestPaymentLink,
    openLedger,
    scrollToSection,
  } = useReservationPage();
  const money = format.money;
  const deposit = useDepositWords();
  const status: string = reservation.status;
  const cancelled = status === "cancelled" || status === "rejected" || status === "declined";
  const writes = canWrite && !readOnly;

  return (
    <div className="flex flex-col">
      <MoneyRow
        label={t("counter.money.rentalTotal")}
        value={money(m.rentalTotal)}
        strong
        dataAttr="money-rental-total"
        onClick={() => scrollToSection("price-breakdown")}
      />
      <MoneyRow
        label={t("payment.paid")}
        value={money(m.rentalPaid)}
        tone={m.rentalPaid > 0 ? "success" : "muted"}
        dataAttr="money-paid"
        onClick={() => openLedger("payments")}
      />
      {m.rentalOverpaid > 0 ? (
        <MoneyRow
          label={t("counter.money.overpaid")}
          value={money(m.rentalOverpaid)}
          tone="warning"
          dataAttr="money-overpaid"
          onClick={() => openLedger("payments")}
        />
      ) : (
        <MoneyRow
          label={cancelled ? t("counter.money.unpaidCancelled") : t("counter.money.due")}
          value={money(m.rentalDue)}
          tone={m.rentalDue > 0 && !cancelled ? "warning" : "muted"}
          dataAttr="money-due"
          // Nothing left: a fact, not a way somewhere.
          onClick={
            m.rentalDue <= 0
              ? undefined
              : !cancelled && writes && model.cashAmount === 0
                ? () => recordPayment({ amount: m.rentalDue })
                : () => openLedger("payments")
          }
        />
      )}
      {m.lateFee ? (
        <MoneyRow
          label={t("payment.types.lateFee")}
          detail={
            m.lateFee.due > 0
              ? undefined
              : m.lateFee.suggested > 0
                ? t("lateFee.suggestedShort")
                : t("payment.paid")
          }
          detailTone={m.lateFee.due > 0 || m.lateFee.suggested > 0 ? undefined : "success"}
          value={money(m.lateFee.due || m.lateFee.applied || m.lateFee.suggested)}
          tone={m.lateFee.due > 0 ? "warning" : "muted"}
          dataAttr="money-late-fee"
          onClick={() => openLedger("lateFee")}
        />
      ) : null}
      {m.damageFees > 0 ? (
        <MoneyRow
          label={t("payment.damages")}
          value={money(m.damageFees)}
          dataAttr="money-damages"
          onClick={() => openLedger("payments")}
        />
      ) : null}
      {m.refund ? (
        <MoneyRow
          label={
            m.refund.state === "failed"
              ? t("counter.money.refundFailed")
              : t("counter.money.refundPending")
          }
          value={money(m.refund.amount)}
          tone={m.refund.state === "failed" ? "destructive" : "warning"}
          dataAttr="money-refund"
          onClick={() => openLedger("payments")}
        />
      ) : null}
      {model.cashAmount > 0 && writes ? (
        <div className="py-xs">
          <SplitAction
            dataAttr="counter-cash"
            variant="outline"
            onMain={() => recordPayment({ method: "cash", amount: model.cashAmount })}
            more={[
              {
                id: "cash-card",
                label: t("payment.methods.card"),
                onSelect: () => recordPayment({ method: "card", amount: model.cashAmount }),
              },
              {
                id: "cash-transfer",
                label: t("payment.methods.transfer"),
                onSelect: () => recordPayment({ method: "transfer", amount: model.cashAmount }),
              },
              {
                id: "cash-check",
                label: t("payment.methods.check"),
                onSelect: () => recordPayment({ method: "check", amount: model.cashAmount }),
              },
              {
                id: "cash-other-amount",
                label: t("counter.money.otherAmount"),
                onSelect: () => recordPayment({ amount: null }),
              },
              {
                id: "cash-request-link",
                label: t("counter.money.requestLink"),
                disabledReason: stripeConfigured ? undefined : t("counter.disabled.connectStripe"),
                onSelect: requestPaymentLink,
              },
            ]}
            moreLabel={t("counter.money.otherWays")}
            groupClassName="w-full"
            mainClassName="min-w-0 flex-1 justify-start"
          >
            <Wallet data-slot="icon" />
            <span className="tabular-nums">
              {t("counter.primary.cash", { amount: money(model.cashAmount) })}
            </span>
            <Kbd className="ms-auto pointer-coarse:hidden">{shortcuts.recordPayment}</Kbd>
          </SplitAction>
        </div>
      ) : null}
      <MoneyRow
        // The landing demo's cue: on the copy in view at its width (the side panel).
        data-reservation-deposit={phone ? undefined : true}
        label={t("payment.deposit")}
        detail={deposit.detail}
        detailTone={deposit.detailTone}
        value={deposit.value}
        tone={deposit.tone}
        dataAttr="money-deposit"
        onClick={m.deposit.amount > 0 ? () => openLedger("deposit") : undefined}
      />
      {status !== "pending" && status !== "quote" ? (
        <MoneyRow
          label={t("counter.money.invoice")}
          value={invoiceNumber ?? t("counter.money.noneYet")}
          tone={invoiceNumber ? undefined : "muted"}
          dataAttr="money-invoice"
          onClick={() => scrollToSection("documents")}
        />
      ) : null}
    </div>
  );
};

// ── Open points ──────────────────────────────────────────────────────────────

const OpenPointRow = ({ point, compact = false }: { point: CounterPoint; compact?: boolean }) => {
  const t = useTranslations("dashboard.reservations");
  const { run, canWrite, readOnly } = useReservationPage();
  // A member who may not write reads the point; only reading actions stay.
  const writable = (canWrite && !readOnly) || READ_ONLY_COUNTER_ACTIONS.has(point.action);
  const reason = point.disabledReason ?? (writable ? undefined : t("counter.disabled.readOnly"));

  const button = (
    <SplitAction
      dataAttr={`point-${point.id}`}
      variant="outline"
      size="sm"
      onMain={() => run(point.action)}
      more={
        reason
          ? undefined
          : point.more?.map((choice) => ({ ...choice, onSelect: () => run(choice.id) }))
      }
      moreLabel={t("counter.primary.moreFor", { action: point.actionLabel })}
      disabled={Boolean(reason)}
    >
      {point.actionLabel}
    </SplitAction>
  );

  return (
    <li className={cn("flex items-center gap-m py-s", !compact && "@max-[20rem]/panel:flex-wrap")}>
      <span
        aria-hidden
        className="mt-[2px] flex size-4 shrink-0 self-start text-muted-foreground [&_svg]:size-4"
      >
        {POINT_ICON[point.icon]}
      </span>
      {/* The amount and the state are the point: the words wrap, never cut. */}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("text-body-m text-pretty", point.warning && "text-warning")}>
          {point.label}
        </span>
        {point.detail ? (
          <span
            className={cn(
              "text-body-s text-pretty text-muted-foreground",
              point.blocking && "text-warning",
            )}
          >
            {point.detail}
          </span>
        ) : null}
      </span>
      <span className="ms-auto shrink-0 @max-[20rem]/panel:ps-[calc(1rem+var(--space-m))]">
        {reason ? (
          <Tooltip>
            <TooltipTrigger render={<span className="inline-flex" />}>{button}</TooltipTrigger>
            <TooltipContent>{reason}</TooltipContent>
          </Tooltip>
        ) : (
          button
        )}
      </span>
    </li>
  );
};

/** Open points shown on the wide counter; the rest fold under "+N more". */
export const MAX_POINTS = 3;

const OpenPoints = ({ all = false }: { all?: boolean }) => {
  const t = useTranslations("dashboard.reservations");
  const { model } = useReservationPage();
  if (model.points.length === 0) return null;
  const shown = all ? model.points : model.points.slice(0, MAX_POINTS);
  const hidden = all ? [] : model.points.slice(MAX_POINTS);

  return (
    <div>
      {model.pointsHeading ? (
        <p className="text-body-s font-medium text-muted-foreground">{model.pointsHeading}</p>
      ) : null}
      <ul className="mt-xs flex flex-col">
        {shown.map((point) => (
          <OpenPointRow key={point.id} point={point} />
        ))}
      </ul>
      {hidden.length > 0 ? (
        <Popover>
          <PopoverTrigger
            data-attr="reservation-detail.open-points-more"
            className="-mx-s mt-xxs flex w-[calc(100%+var(--space-s)*2)] items-center gap-xs corner-s px-s py-xs text-body-s font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("counter.morePoints", { count: hidden.length })}
            <ChevronRight aria-hidden className="size-3.5" />
          </PopoverTrigger>
          <PopoverPopup side="left" align="end" className="w-80">
            <p className="text-body-s font-medium text-muted-foreground">
              {t("counter.allPoints")}
            </p>
            <ul className="mt-xs flex flex-col">
              {model.points.map((point) => (
                <OpenPointRow key={point.id} point={point} compact />
              ))}
            </ul>
          </PopoverPopup>
        </Popover>
      ) : null}
    </div>
  );
};

// ── Last event ───────────────────────────────────────────────────────────────

const LastEventRow = ({ label }: { label: string | null }) => {
  const t = useTranslations("dashboard.reservations");
  const { scrollToSection, shortcuts } = useReservationPage();
  if (!label) return null;
  return (
    <button
      type="button"
      data-attr="reservation-detail.counter-last-event"
      onClick={() => scrollToSection("history")}
      className="-mx-s flex w-[calc(100%+var(--space-s)*2)] items-center gap-m corner-s px-s py-xs text-start outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* Two lines at most: the "when" at its end stays in view. */}
      <span className="line-clamp-2 min-w-0 flex-1 text-body-s text-pretty text-muted-foreground">
        <span className="font-medium text-foreground">{t("counter.last")}</span> · {label}
      </span>
      <Kbd className="pointer-coarse:hidden">{shortcuts.history}</Kbd>
      <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
    </button>
  );
};

// ── The panel ────────────────────────────────────────────────────────────────

/**
 * The counter: one card, the status Ciel as its band, then the transition,
 * the money and the open points. On a phone the transition moves to the
 * bottom bar and every open point shows. In the one-column layout wider than
 * a phone (a tablet, a narrow window), the transition stays in the card with
 * its key, and the card reads in two columns: the next step, then the money.
 */
export const ReservationCounterPanel = ({
  lastLabel,
  phone = false,
}: {
  lastLabel: string | null;
  phone?: boolean;
}) => {
  const t = useTranslations("dashboard.reservations");
  const { reservation, model, currency, canWrite, readOnly, runSecondary, primaryPending } =
    useReservationPage();
  const writes = canWrite && !readOnly;
  const skyStatus = model.phase === "pending-payment" ? "payment" : reservation.status;

  return (
    <section
      aria-label={t("counter.nextStep")}
      data-counter-panel
      className="@container/panel overflow-hidden corner-xl bg-card shadow-card"
    >
      <StatusCover status={skyStatus} icon={PHASE_ICON[model.phase]} />
      <div className="flex flex-col px-xxl pt-[calc(var(--space-xxl)*1.5)] pb-xxl @min-[40rem]/panel:grid @min-[40rem]/panel:grid-cols-2 @min-[40rem]/panel:gap-x-[calc(var(--space-xxl)*1.5)]">
        {/* A gap, not a margin: the phone copy's hidden transition takes no room. */}
        <Block className="flex flex-col gap-xl">
          <div>
            <h2
              className={cn(
                "text-body-l font-heavy text-balance",
                model.late && "text-destructive",
              )}
            >
              {model.title}
              {model.phase === "ongoing-late" && reservation.lateFee ? (
                <LateFeeEstimate
                  reservationId={reservation.id}
                  lateFee={reservation.lateFee}
                  currency={currency}
                  readOnly={readOnly}
                />
              ) : null}
            </h2>
            {model.subtitle ? (
              <p className="mt-xxs text-body-m text-pretty text-muted-foreground">
                {model.subtitle}
              </p>
            ) : null}
          </div>
          {writes && (model.primary || model.secondary) ? (
            // The phone's copy: in the bottom bar below 40rem, here above.
            <div
              className={cn("flex-col gap-s", phone ? "hidden @min-[40rem]/detail:flex" : "flex")}
            >
              <PrimaryTransition />
              {model.secondary ? (
                <SplitAction
                  dataAttr="counter-hand-over-now"
                  variant="outline"
                  size="lg"
                  onMain={runSecondary}
                  moreLabel={t("counter.primary.moreOptions")}
                  isPending={primaryPending && !model.primary}
                  groupClassName="w-full"
                >
                  <ArrowUpRight data-slot="icon" />
                  {model.secondary.label}
                </SplitAction>
              ) : null}
            </div>
          ) : null}
          {model.quietNote ? (
            <p className="flex items-center gap-s text-body-m text-muted-foreground">
              {model.quietDone ? (
                <CircleCheck aria-hidden className="size-4 shrink-0 text-success" />
              ) : null}
              {model.quietNote}
            </p>
          ) : null}
        </Block>
        <Block className="@min-[40rem]/panel:edge-t-none @min-[40rem]/panel:pt-zero">
          <MoneyBlock phone={phone} />
        </Block>
        {model.points.length > 0 ? (
          <Block className="@min-[40rem]/panel:col-span-2">
            <OpenPoints all={phone} />
          </Block>
        ) : null}
        {!phone && lastLabel ? (
          <Block className="py-m last:pb-zero @min-[40rem]/panel:col-span-2">
            <LastEventRow label={lastLabel} />
          </Block>
        ) : null}
      </div>
    </section>
  );
};
