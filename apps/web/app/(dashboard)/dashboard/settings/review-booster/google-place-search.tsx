"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  Spinner,
  useControlsDisabled,
} from "@louez/ui";
import { SearchIcon, StarIcon, StoreIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import type { PlaceSearchResult } from "@/lib/google-places";

import { fetchGooglePlaceDetails, searchGooglePlaces } from "./actions";

export type GooglePlace = {
  placeId: string;
  name: string;
  address: string;
  rating: number | null;
  reviewCount: number | null;
};

interface GooglePlaceSearchProps {
  onPlaceSelect: (place: GooglePlace) => void;
  disabled?: boolean;
  /** The id a visible label points to; without one, the field names itself. */
  inputId?: string;
  autoFocus?: boolean;
}

/**
 * A search for a Google listing by name. The results are listed under the
 * field, in the flow (not floating), so the search works the same in a card
 * and in a dialog.
 */
export function GooglePlaceSearch({
  onPlaceSelect,
  disabled = false,
  inputId,
  autoFocus,
}: GooglePlaceSearchProps) {
  const controlsDisabled = useControlsDisabled();
  const t = useTranslations("dashboard.settings.reviewBooster");
  const tc = useTranslations("common");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  // The search itself failed (refused or unreachable): said as an error, not "no results".
  const [searchFailed, setSearchFailed] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    [],
  );

  const search = async (searchQuery: string) => {
    if (searchQuery.trim().length < 2) {
      setResults([]);
      setHasSearched(false);
      return;
    }
    setIsSearching(true);
    try {
      const response = await searchGooglePlaces(searchQuery);
      setResults(response.results ?? []);
      setSearchFailed("error" in response && Boolean(response.error));
      setHasSearched(true);
    } catch (error) {
      console.error("Error searching places:", error);
      setResults([]);
      setSearchFailed(true);
      setHasSearched(true);
    } finally {
      setIsSearching(false);
    }
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setQuery(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(value), 300);
  };

  const reset = () => {
    setQuery("");
    setResults([]);
    setHasSearched(false);
    setSearchFailed(false);
  };

  const handleSelect = async (place: PlaceSearchResult) => {
    const fromResult: GooglePlace = {
      placeId: place.placeId,
      name: place.name,
      address: place.address,
      rating: place.rating || null,
      reviewCount: place.reviewCount || null,
    };
    setIsLoadingDetails(true);
    try {
      // The full details carry the current rating and review count.
      const response = await fetchGooglePlaceDetails(place.placeId);
      const details = response.details;
      onPlaceSelect(
        details
          ? {
              placeId: details.placeId,
              name: details.name,
              address: details.address,
              rating: details.rating,
              reviewCount: details.reviewCount,
            }
          : fromResult,
      );
    } catch (error) {
      console.error("Error fetching place details:", error);
      onPlaceSelect(fromResult);
    } finally {
      setIsLoadingDetails(false);
      reset();
    }
  };

  const busy = isSearching || isLoadingDetails;
  const showsList = hasSearched && query.trim().length >= 2;

  return (
    <div className="min-w-0 space-y-s">
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput
          id={inputId}
          type="text"
          aria-label={inputId ? undefined : t("searchPlace")}
          placeholder={t("intro.searchPlaceholder")}
          value={query}
          onChange={handleInputChange}
          disabled={disabled || isLoadingDetails}
          autoFocus={autoFocus}
          // Breathing room after the search icon, as in SearchInput.
          className="pl-xs"
        />
        {(busy || query) && (
          <InputGroupAddon align="inline-end">
            {busy ? (
              <Spinner className="size-4" />
            ) : (
              <InputGroupButton
                size="icon-xs"
                disabled={controlsDisabled}
                onClick={reset}
                aria-label={tc("reset")}
              >
                <X aria-hidden="true" />
              </InputGroupButton>
            )}
          </InputGroupAddon>
        )}
      </InputGroup>

      {showsList &&
        (results.length > 0 ? (
          <ul className="min-w-0 corner-l edge-s p-xs">
            {results.map((place) => (
              <li key={place.placeId}>
                <button
                  disabled={controlsDisabled || isLoadingDetails}
                  type="button"
                  onClick={() => handleSelect(place)}
                  className={cn(
                    "flex w-full min-w-0 items-center gap-l corner-m px-m py-s text-left outline-none",
                    "hover:bg-well-hover focus-visible:bg-well-hover transition-colors",
                  )}
                >
                  {place.photoUrl ? (
                    <span className="bg-muted relative size-10 shrink-0 overflow-hidden corner-s">
                      <Image
                        src={place.photoUrl}
                        alt=""
                        fill
                        className="object-cover"
                        unoptimized
                      />
                    </span>
                  ) : (
                    <span className="bg-muted flex size-10 shrink-0 items-center justify-center corner-s">
                      <StoreIcon className="text-muted-foreground size-4" />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{place.name}</span>
                    <span className="text-muted-foreground flex min-w-0 items-center gap-xs text-body-s">
                      <span className="truncate">{place.address}</span>
                      {place.rating && (
                        <span className="flex shrink-0 items-center gap-xxs">
                          · <StarIcon className="fill-rating text-rating size-3" />
                          {place.rating.toFixed(1)}
                          {place.reviewCount ? ` (${place.reviewCount})` : null}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : busy ? null : searchFailed ? (
          <p role="alert" className="text-destructive-ink px-m py-s text-body-m">
            {t("searchFailed")}
          </p>
        ) : (
          <p className="text-muted-foreground px-m py-s text-body-m">{t("noResults")}</p>
        ))}
    </div>
  );
}
