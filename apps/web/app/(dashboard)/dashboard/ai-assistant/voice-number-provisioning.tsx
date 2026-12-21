"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Check, Copy, MapPin, RefreshCw, Search } from "lucide-react";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  toastManager,
} from "@louez/ui";
import { CreditCardIcon, InfoCircleIcon, TriangleAlertIcon } from "@louez/ui/icons";
import { CountryFlag } from "@louez/ui/icons/flags";
import {
  RadioCard,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn } from "@louez/utils";

import {
  linkVoiceNumber,
  provisionVoiceNumber,
  searchVoiceNumbers,
} from "./voice-provisioning-actions";
import { VoiceTariffChip } from "./voice/voice-tariff-chip";
import { openAiCreditsTopup } from "@/components/dashboard/ai-credits-topup-host";
import { PhoneInput } from "@/components/ui/phone-input";
import { SearchInput } from "@/components/ui/search-input";
import { getCountryName } from "@louez/utils/countries";
import { formatPhoneForDisplay } from "@/lib/sms/phone";
import { supportsAreaCodeFilter } from "@/lib/voice/number-filter";
import type { AvailableNumber } from "@/lib/voice/types";
import { PurchaseEntry } from "@/components/native/purchase-entry";
import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";

// Countries the operator's telephony account most commonly serves. Extend as
// needed — the server accepts any ISO-3166 alpha-2 code.
const FIRST_NUMBERS = 6;

const COUNTRIES = ["FR", "BE", "LU", "CH", "ES", "IT", "DE", "NL", "PT", "GB", "US", "CA"] as const;

/** The two ways to give the agent a line. */
type NumberPath = "rent" | "link";

/**
 * Step 1 of the voice agent: two cards for the two ways to get a line — a
 * number provisioned for the agent, or one the store already owns — each with
 * its tariff. Under the chosen card, its form: the available numbers to pick
 * from (one action takes the selected one), or the webhook and the number to
 * link. Once a number is bound, the setup's step 2 shows it instead.
 *
 * Inside the Louez app a number is never rented (it is paid in credits every
 * month, lib/native/purchases.ts): only the form to link one the store already
 * owns, and the server refuses a rental from the app anyway.
 */
interface VoiceNumberProvisioningProps {
  webhookUrl: string;
  defaultCountry: string;
  disabled: boolean;
  /** Monthly number rental in credits (null = free / not configured). */
  numberRentalCredits: number | null;
  /** Flat voice tariff in credits per minute (null = not configured). */
  voiceCreditsPerMinute: number | null;
  /** Whether the balance covers one rental cycle. */
  hasRentalFunds: boolean;
  /** A number was provisioned or linked (before the page refreshes). */
  onBound?: () => void;
}

export const VoiceNumberProvisioning = ({
  webhookUrl,
  defaultCountry,
  disabled,
  numberRentalCredits,
  voiceCreditsPerMinute,
  hasRentalFunds,
  onBound,
}: VoiceNumberProvisioningProps) => {
  const t = useTranslations("dashboard.settings.aiVoiceAgent.number");
  const tSetup = useTranslations("dashboard.settings.aiVoiceAgent.setup");
  const te = useTranslations("errors");
  const tProducts = useTranslations("dashboard.products");
  const tCustomerFields = useTranslations("dashboard.customers.fields");
  const tPaymentModal = useTranslations("dashboard.reservations.requestPaymentModal");
  const locale = useLocale();
  const router = useRouter();
  const purchasesAllowed = usePurchasesAllowed();

  // Countries sorted by localized name, so the list reads naturally in every
  // language instead of following the ISO-code order of COUNTRIES.
  const countries = useMemo(
    () =>
      COUNTRIES.map((code) => ({ code, name: getCountryName(code, locale) })).sort((a, b) =>
        a.name.localeCompare(b.name, locale),
      ),
    [locale],
  );

  const [country, setCountry] = useState(
    (COUNTRIES as readonly string[]).includes(defaultCountry) ? defaultCountry : "FR",
  );
  // The digit filter means "area code" for US/CA and "contains" elsewhere —
  // the label, hint and server parameter all follow this flag.
  const isAreaCodeCountry = supportsAreaCodeFilter(country);
  const [filterInput, setFilterInput] = useState("");
  const [appliedFilter, setAppliedFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [chosenPath, setPath] = useState<NumberPath>("rent");
  const path: NumberPath = purchasesAllowed ? chosenPath : "link";
  const [selectedNumber, setSelectedNumber] = useState<string | null>(null);
  const [manualNumber, setManualNumber] = useState("");

  /** Translate an 'errors.*' key, falling back to the raw key. */
  const showError = (key: string): string => {
    const short = key.replace(/^errors\./, "");
    return te.has(short) ? te(short) : key;
  };

  // A server action that THROWS (not returns {error}) reaches onError — surface it
  // instead of failing silently.
  const onError = () => setError(showError("errors.unexpected"));

  // The label says « Copié » too, not only the icon; a refused clipboard
  // (permissions, insecure context) says so instead of doing nothing.
  const { copy, copied } = useCopyToClipboard({
    timeout: 1500,
    onError: () => toastManager.add({ title: tPaymentModal("copyFailed"), type: "error" }),
  });

  // Selecting a country (and optionally an area code) loads the available
  // numbers directly — no separate "search" step. Results are cached per query.
  const numbersQuery = useQuery({
    queryKey: ["voice-numbers", country, appliedFilter],
    queryFn: () =>
      searchVoiceNumbers({
        country,
        numberFilter: appliedFilter || undefined,
      }),
    // Numbers to rent are not searched where none can be rented.
    enabled: !disabled && purchasesAllowed,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const numbersResult = numbersQuery.data;
  const listError =
    numbersResult && "error" in numbersResult
      ? showError(numbersResult.error)
      : numbersQuery.isError
        ? showError("errors.unexpected")
        : null;
  const numbers: AvailableNumber[] =
    numbersResult && "numbers" in numbersResult ? numbersResult.numbers : [];

  // Six numbers to choose from at first (most pick the first one); the
  // rest on demand, folded again by a new country or search.
  const [showAll, setShowAll] = useState(false);
  const shownNumbers = showAll ? numbers : numbers.slice(0, FIRST_NUMBERS);

  const clearFilter = () => {
    setFilterInput("");
    setAppliedFilter("");
    setShowAll(false);
  };

  const selectCountry = (value: string) => {
    setCountry(value);
    setFilterInput("");
    setAppliedFilter("");
    setShowAll(false);
  };

  const provisionMutation = useMutation({
    mutationFn: provisionVoiceNumber,
    onError,
    onSuccess: (result) => {
      if ("error" in result) {
        setError(showError(result.error));
        return;
      }
      toastManager.add({ title: t("provisioned"), type: "success" });
      onBound?.();
      router.refresh();
    },
  });

  const linkMutation = useMutation({
    mutationFn: linkVoiceNumber,
    onError,
    onSuccess: (result) => {
      if ("error" in result) {
        setError(showError(result.error));
        return;
      }
      toastManager.add({ title: t("linked"), type: "success" });
      onBound?.();
      router.refresh();
    },
  });

  // The server refuses a purchase the balance can't cover: the numbers and
  // the action are shown, but not usable, until the balance is topped up.
  const lacksFunds = numberRentalCredits !== null && !hasRentalFunds;
  // The first number is preselected; a new search keeps the choice only if
  // the number is still listed.
  const chosenNumber =
    numbers.find((number) => number.phoneNumber === selectedNumber)?.phoneNumber ??
    numbers[0]?.phoneNumber ??
    null;

  const perMinuteChip =
    voiceCreditsPerMinute !== null ? (
      <VoiceTariffChip>
        {tSetup("perMinuteChip", { credits: voiceCreditsPerMinute })}
      </VoiceTariffChip>
    ) : null;

  const choiceCard = (value: NumberPath, title: string, description: string, chips: ReactNode) => (
    // The text leads, left-aligned; the radio ends the card, centred on its height.
    <RadioCard value={value} className="min-w-0 [&>[data-slot=radio-card-indicator]]:order-last">
      <RadioCardContent className="gap-m">
        <span className="space-y-xxs">
          <RadioCardTitle>{title}</RadioCardTitle>
          <RadioCardDescription>{description}</RadioCardDescription>
        </span>
        {chips && <span className="flex flex-wrap gap-s">{chips}</span>}
      </RadioCardContent>
    </RadioCard>
  );

  return (
    <div className="space-y-xl">
      {/* The choice between a rented number and one the store owns; inside
          the app, only the latter's form. */}
      {purchasesAllowed && (
        <>
          <p className="text-muted-foreground text-body-m">{tSetup("why")}</p>
          <RadioCardGroup
            aria-label={tSetup("step1")}
            value={path}
            onValueChange={(value) => {
              setError(null);
              setPath(value as NumberPath);
            }}
            columns={2}
            className="gap-m"
          >
            {choiceCard(
              "rent",
              t("title"),
              t("costNote"),
              <>
                {numberRentalCredits !== null && (
                  <VoiceTariffChip>
                    {tSetup("rentalChip", { credits: numberRentalCredits })}
                  </VoiceTariffChip>
                )}
                {perMinuteChip}
              </>,
            )}
            {choiceCard("link", t("advanced"), t("manualSetup"), perMinuteChip)}
          </RadioCardGroup>
        </>
      )}

      {error && (
        <Alert variant="error">
          <TriangleAlertIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {path === "rent" && (
        <div className="space-y-xl">
          {lacksFunds && (
            <Alert variant="warning">
              <TriangleAlertIcon />
              <AlertTitle>{tSetup("insufficientTitle")}</AlertTitle>
              <AlertDescription className="space-y-m">
                <p>{tSetup("insufficientBody", { credits: numberRentalCredits })}</p>
                <PurchaseEntry>
                  <Button
                    type="button"
                    size="sm"
                    touch
                    className="gap-s self-start transition-transform duration-150 ease-out active:scale-[0.96]"
                    onClick={openAiCreditsTopup}
                  >
                    <CreditCardIcon className="h-3.5 w-3.5" />
                    {tSetup("insufficientCta")}
                  </Button>
                </PurchaseEntry>
              </AlertDescription>
            </Alert>
          )}

          {/* Pick a country — numbers load right away. The digits are an
              optional refinement applied on top. */}
          <div className="grid gap-l sm:grid-cols-2">
            <div className="grid gap-s">
              <Label htmlFor="voice-number-country">{t("country")}</Label>
              <Select value={country} onValueChange={(value) => value && selectCountry(value)}>
                <SelectTrigger id="voice-number-country">
                  <SelectValue>
                    {(value) => {
                      if (typeof value !== "string" || !value) return null;
                      const name = getCountryName(value, locale);
                      return (
                        <span className="inline-flex items-center gap-m">
                          <CountryFlag
                            country={value}
                            countryName={name}
                            className="h-4 w-6 shrink-0 corner-s [&_img]:size-full [&_svg]:size-full"
                          />
                          <span>{name}</span>
                        </span>
                      );
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {countries.map(({ code, name }) => (
                    <SelectItem key={code} value={code} label={name}>
                      <span className="sr-only">{name}</span>
                      <span aria-hidden className="inline-flex items-center gap-m">
                        <CountryFlag
                          country={code}
                          countryName={name}
                          className="h-4 w-6 shrink-0 corner-s [&_img]:size-full [&_svg]:size-full"
                        />
                        <span>{name}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-s">
              <div className="flex items-center gap-s">
                <Label htmlFor="voice-number-filter">
                  {isAreaCodeCountry ? t("areaCode") : t("contains")}
                </Label>
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <InfoCircleIcon className="text-muted-foreground h-3.5 w-3.5 cursor-help" />
                      }
                    />
                    <TooltipContent side="top" className="max-w-xs">
                      <p>{isAreaCodeCountry ? t("areaCodeHint") : t("containsHint")}</p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <div className="flex gap-m">
                <SearchInput
                  id="voice-number-filter"
                  // The dashboard's search shortcut stays with the page search.
                  enableShortcut={false}
                  clearLabel={tProducts("clearSearch")}
                  onClear={clearFilter}
                  value={filterInput}
                  onChange={(event) => setFilterInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      setAppliedFilter(filterInput.trim());
                      setShowAll(false);
                    }
                  }}
                  placeholder={
                    isAreaCodeCountry ? t("areaCodePlaceholder") : t("containsPlaceholder")
                  }
                  inputMode="numeric"
                  groupClassName="flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  touch
                  aria-label={t("search")}
                  disabled={disabled || numbersQuery.isFetching}
                  onClick={() => {
                    setAppliedFilter(filterInput.trim());
                    setShowAll(false);
                  }}
                >
                  <Search className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          {listError ? (
            // retry: false on the query, so the way to try again is here.
            <Alert variant="error">
              <TriangleAlertIcon />
              <AlertDescription>{listError}</AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  touch
                  isPending={numbersQuery.isFetching}
                  onClick={() => void numbersQuery.refetch()}
                >
                  <RefreshCw data-slot="icon" />
                  {te("tryAgain")}
                </Button>
              </AlertAction>
            </Alert>
          ) : numbersQuery.isFetching ? (
            <div
              className={cn(
                "flex items-center justify-center gap-m",
                "corner-m edge-s border-dashed py-[calc(var(--space-xxl)*4/3)]",
                "text-body-m",
                "text-muted-foreground",
              )}
            >
              <Spinner aria-hidden className="size-4" />
              {t("searching")}
            </div>
          ) : !numbersResult ? (
            <div
              className={cn(
                "corner-m edge-s border-dashed px-xl py-[calc(var(--space-xxl)*4/3)]",
                "text-center text-body-m",
                "text-muted-foreground",
              )}
            >
              {t("searchHint")}
            </div>
          ) : numbers.length === 0 ? (
            <div
              className={cn(
                "flex flex-col items-center gap-l",
                "corner-m edge-s border-dashed px-xl py-[calc(var(--space-xxl)*4/3)]",
                "text-center text-body-m",
                "text-muted-foreground",
              )}
            >
              <p>{t("noResults")}</p>
              {/* Digits narrowed the list to nothing: one click back to the
                  country's numbers. */}
              {appliedFilter && (
                <Button type="button" variant="outline" size="sm" touch onClick={clearFilter}>
                  {tProducts("clearSearch")}
                </Button>
              )}
            </div>
          ) : (
            <>
              <RadioCardGroup
                aria-label={t("title")}
                value={chosenNumber}
                onValueChange={(value) => setSelectedNumber(String(value))}
                disabled={disabled || lacksFunds || provisionMutation.isPending}
                density="row"
                columns={2}
              >
                {shownNumbers.map((number) => (
                  <RadioCard
                    key={number.phoneNumber}
                    value={number.phoneNumber}
                    className="min-h-14 min-w-0 gap-l py-l"
                  >
                    <RadioCardContent className="gap-zero">
                      <RadioCardTitle className="tabular-nums">
                        {formatPhoneForDisplay(number.phoneNumber)}
                      </RadioCardTitle>
                      {(number.locality || number.region) && (
                        <RadioCardDescription className="flex items-center gap-xs text-body-s">
                          <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                          <span className="truncate">
                            {[number.locality, number.region].filter(Boolean).join(", ")}
                          </span>
                        </RadioCardDescription>
                      )}
                    </RadioCardContent>
                  </RadioCard>
                ))}
              </RadioCardGroup>

              {/* A few numbers first: the rest on demand. */}
              <div className="flex flex-wrap items-center justify-between gap-m">
                {numbers.length > shownNumbers.length ? (
                  <Button type="button" variant="ghost" touch onClick={() => setShowAll(true)}>
                    {t("showMore", { count: numbers.length - shownNumbers.length })}
                  </Button>
                ) : (
                  <span />
                )}
                <Button
                  type="button"
                  touch
                  className="shrink-0 gap-m max-sm:w-full"
                  isPending={provisionMutation.isPending}
                  disabled={disabled || lacksFunds || !chosenNumber || provisionMutation.isPending}
                  onClick={() => {
                    if (!chosenNumber) return;
                    setError(null);
                    provisionMutation.mutate({ phoneNumber: chosenNumber });
                  }}
                >
                  <Check data-slot="icon" />
                  {t("provision")}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* A number the store already owns: point its webhook here, then link it. */}
      {path === "link" && (
        <div className="space-y-xl">
          <div className="space-y-s">
            <p className="text-muted-foreground text-body-m">{t("manualHint")}</p>
            {/* A pill like the Copy button inside it: concentric corners. */}
            <div className="bg-muted flex min-w-0 items-center gap-m corner-full edge-s py-xs ps-xl pe-xs">
              <code className="min-w-0 flex-1 truncate text-body-s">{webhookUrl}</code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                touch
                className="shrink-0"
                onClick={() => void copy(webhookUrl)}
              >
                {copied ? <Check data-slot="icon" /> : <Copy data-slot="icon" />}
                {copied ? tCustomerFields("copied") : t("copy")}
              </Button>
            </div>
          </div>

          <div className="space-y-s">
            <Label htmlFor="voice-manual-number">{t("manualNumber")}</Label>
            <div className="flex flex-col gap-m sm:flex-row">
              <PhoneInput
                id="voice-manual-number"
                value={manualNumber}
                onChange={setManualNumber}
                defaultCountry={defaultCountry}
                className="min-w-0 flex-1"
              />
              <Button
                type="button"
                touch
                isPending={linkMutation.isPending}
                disabled={disabled || manualNumber.trim().length === 0}
                onClick={() => {
                  setError(null);
                  linkMutation.mutate({ phoneNumber: manualNumber.trim() });
                }}
              >
                {t("link")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
