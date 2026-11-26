"use client";

import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { Check, Copy, Loader2, MapPin, RefreshCw, Search } from "lucide-react";

import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Label,
  Radio,
  RadioGroup,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  toastManager,
} from "@louez/ui";
import {
  CreditCardIcon,
  InfoCircleIcon,
  LinkIcon,
  PhoneCallIcon,
  TriangleAlertIcon,
} from "@louez/ui/icons";
import { CountryFlag } from "@louez/ui/icons/flags";
import { cn } from "@louez/utils";

import {
  linkVoiceNumber,
  provisionVoiceNumber,
  searchVoiceNumbers,
} from "./voice-provisioning-actions";
import { VoiceTariffChip } from "./voice/voice-tariff-chip";
import { openAiCreditsTopup } from "@/components/dashboard/ai-credits-topup-host";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { PhoneInput } from "@/components/ui/phone-input";
import { SearchInput } from "@/components/ui/search-input";
import { getCountryName } from "@louez/utils/countries";
import { formatPhoneForDisplay } from "@/lib/sms/phone";
import { supportsAreaCodeFilter } from "@/lib/voice/number-filter";
import type { AvailableNumber } from "@/lib/voice/types";

// Countries the operator's telephony account most commonly serves. Extend as
// needed — the server accepts any ISO-3166 alpha-2 code.
const COUNTRIES = ["FR", "BE", "LU", "CH", "ES", "IT", "DE", "NL", "PT", "GB", "US", "CA"] as const;

/** The two ways to give the agent a line. */
type NumberPath = "rent" | "link";

/**
 * Step 1 of the voice agent: two cards for the two ways to get a line — a
 * number provisioned for the agent, or one the store already owns — each with
 * its tariff. Under the chosen card, its form: the available numbers to pick
 * from (one action takes the selected one), or the webhook and the number to
 * link. Once a number is bound, the setup's step 2 shows it instead.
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
  const [path, setPath] = useState<NumberPath>("rent");
  const [selectedNumber, setSelectedNumber] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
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
  const copiedTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copiedTimeout.current) clearTimeout(copiedTimeout.current);
    },
    [],
  );
  const copyWebhook = async () => {
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(webhookUrl);
    } catch {
      toastManager.add({ title: tPaymentModal("copyFailed"), type: "error" });
      return;
    }
    setCopied(true);
    if (copiedTimeout.current) clearTimeout(copiedTimeout.current);
    copiedTimeout.current = setTimeout(() => setCopied(false), 1500);
  };

  // Selecting a country (and optionally an area code) loads the available
  // numbers directly — no separate "search" step. Results are cached per query.
  const numbersQuery = useQuery({
    queryKey: ["voice-numbers", country, appliedFilter],
    queryFn: () =>
      searchVoiceNumbers({
        country,
        numberFilter: appliedFilter || undefined,
      }),
    enabled: !disabled,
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

  const clearFilter = () => {
    setFilterInput("");
    setAppliedFilter("");
  };

  const selectCountry = (value: string) => {
    setCountry(value);
    setFilterInput("");
    setAppliedFilter("");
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

  const choiceCard = (
    value: NumberPath,
    icon: ComponentType<{ className?: string }>,
    title: string,
    description: string,
    chips: ReactNode,
  ) => (
    <Label
      className={cn(
        "flex min-w-0 cursor-pointer flex-col items-start gap-2 rounded-xl border p-3.5 font-normal sm:p-4",
        "hover:bg-accent/50 has-data-checked:border-primary/48 has-data-checked:bg-accent/50",
      )}
    >
      <span className="flex w-full items-start justify-between gap-3">
        <DashboardIconTile icon={icon} accent="primary" size="sm" />
        <Radio value={value} />
      </span>
      <span className="space-y-0.5">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="text-muted-foreground block text-[13px] leading-snug">{description}</span>
      </span>
      {chips && <span className="flex flex-wrap gap-1.5">{chips}</span>}
    </Label>
  );

  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">{tSetup("why")}</p>

      <RadioGroup
        aria-label={tSetup("step1")}
        value={path}
        onValueChange={(value) => {
          setError(null);
          setPath(value as NumberPath);
        }}
        className="grid gap-3 sm:grid-cols-2"
      >
        {choiceCard(
          "rent",
          PhoneCallIcon,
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
        {choiceCard("link", LinkIcon, t("advanced"), t("manualSetup"), perMinuteChip)}
      </RadioGroup>

      {error && (
        <p role="alert" className="bg-destructive/10 text-destructive rounded-lg p-3 text-sm">
          {error}
        </p>
      )}

      {path === "rent" && (
        <div className="space-y-4">
          {lacksFunds && (
            <Alert variant="warning">
              <TriangleAlertIcon />
              <AlertTitle>{tSetup("insufficientTitle")}</AlertTitle>
              <AlertDescription className="space-y-2">
                <p>{tSetup("insufficientBody", { credits: numberRentalCredits })}</p>
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5 self-start transition-transform duration-150 ease-out active:scale-[0.96] max-sm:h-11"
                  onClick={openAiCreditsTopup}
                >
                  <CreditCardIcon className="h-3.5 w-3.5" />
                  {tSetup("insufficientCta")}
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {/* Pick a country — numbers load right away. The digits are an
              optional refinement applied on top. */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="voice-number-country">{t("country")}</Label>
              <Select value={country} onValueChange={(value) => value && selectCountry(value)}>
                <SelectTrigger id="voice-number-country">
                  <SelectValue>
                    {(value) => {
                      if (typeof value !== "string" || !value) return null;
                      const name = getCountryName(value, locale);
                      return (
                        <span className="inline-flex items-center gap-2">
                          <CountryFlag
                            country={value}
                            countryName={name}
                            className="h-4 w-6 shrink-0 rounded-md [&_img]:size-full [&_svg]:size-full"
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
                      <span aria-hidden className="inline-flex items-center gap-2">
                        <CountryFlag
                          country={code}
                          countryName={name}
                          className="h-4 w-6 shrink-0 rounded-md [&_img]:size-full [&_svg]:size-full"
                        />
                        <span>{name}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <div className="flex items-center gap-1.5">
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
              <div className="flex gap-2">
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
                  className="max-sm:size-11"
                  aria-label={t("search")}
                  disabled={disabled || numbersQuery.isFetching}
                  onClick={() => setAppliedFilter(filterInput.trim())}
                >
                  <Search className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          {listError ? (
            // retry: false on the query, so the way to try again is here.
            <div
              role="alert"
              className="bg-destructive/10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg px-3 py-2.5"
            >
              <p className="text-destructive text-sm">{listError}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="max-sm:h-11"
                isPending={numbersQuery.isFetching}
                onClick={() => void numbersQuery.refetch()}
              >
                <RefreshCw data-slot="icon" />
                {te("tryAgain")}
              </Button>
            </div>
          ) : numbersQuery.isFetching ? (
            <div className="text-muted-foreground flex items-center justify-center gap-2 rounded-lg border border-dashed py-8 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("searching")}
            </div>
          ) : !numbersResult ? (
            <div className="text-muted-foreground rounded-lg border border-dashed px-4 py-8 text-center text-sm">
              {t("searchHint")}
            </div>
          ) : numbers.length === 0 ? (
            <div className="text-muted-foreground flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-8 text-center text-sm">
              <p>{t("noResults")}</p>
              {/* Digits narrowed the list to nothing: one click back to the
                  country's numbers. */}
              {appliedFilter && (
                <Button type="button" variant="outline" size="sm" className="max-sm:h-11" onClick={clearFilter}>
                  {tProducts("clearSearch")}
                </Button>
              )}
            </div>
          ) : (
            <>
              <RadioGroup
                aria-label={t("title")}
                value={chosenNumber}
                onValueChange={(value) => setSelectedNumber(String(value))}
                disabled={disabled || lacksFunds || provisionMutation.isPending}
                className="grid gap-2 sm:grid-cols-2"
              >
                {numbers.map((number) => (
                  <Label
                    key={number.phoneNumber}
                    className={cn(
                      "flex min-h-14 min-w-0 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 font-normal",
                      "hover:bg-accent/50 has-data-checked:border-primary/48 has-data-checked:bg-accent/50",
                      "has-data-disabled:cursor-not-allowed has-data-disabled:opacity-64 has-data-disabled:hover:bg-transparent",
                    )}
                  >
                    <Radio value={number.phoneNumber} />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold tabular-nums">
                        {formatPhoneForDisplay(number.phoneNumber)}
                      </span>
                      {(number.locality || number.region) && (
                        <span className="text-muted-foreground flex items-center gap-1 text-xs">
                          <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                          <span className="truncate">
                            {[number.locality, number.region].filter(Boolean).join(", ")}
                          </span>
                        </span>
                      )}
                    </span>
                  </Label>
                ))}
              </RadioGroup>

              {/* The cost note already sits on the "phone number" card above. */}
              <div className="flex justify-end">
                <Button
                  type="button"
                  className="shrink-0 gap-2 max-sm:h-11 max-sm:w-full"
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
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-sm">{t("manualHint")}</p>
            <div className="bg-muted/40 flex min-w-0 items-center gap-2 rounded-lg border py-1 ps-3 pe-1">
              <code className="min-w-0 flex-1 truncate text-xs">{webhookUrl}</code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 max-sm:h-11"
                onClick={() => void copyWebhook()}
              >
                {copied ? <Check data-slot="icon" /> : <Copy data-slot="icon" />}
                {copied ? tCustomerFields("copied") : t("copy")}
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="voice-manual-number">{t("manualNumber")}</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <PhoneInput
                id="voice-manual-number"
                value={manualNumber}
                onChange={setManualNumber}
                defaultCountry={country}
                className="min-w-0 flex-1"
              />
              <Button
                type="button"
                className="max-sm:h-11"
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
