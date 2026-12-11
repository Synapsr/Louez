"use client";

import { useControlsDisabled } from "@louez/ui";

import { useState, useCallback, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { SearchIcon, StarIcon, StoreIcon } from "@louez/ui/icons";
import { X, Check } from "lucide-react";
import { Input, Spinner } from "@louez/ui";
import { Kbd } from "@louez/ui/components/kbd";
import { Button } from "@louez/ui";
import { cn } from "@louez/utils";
import { searchGooglePlaces, fetchGooglePlaceDetails } from "./actions";
import type { PlaceSearchResult } from "@/lib/google-places";

interface GooglePlaceSearchProps {
  selectedPlace: {
    placeId: string | null;
    name: string | null;
    address: string | null;
    rating: number | null;
    reviewCount: number | null;
  };
  onPlaceSelect: (place: {
    placeId: string;
    name: string;
    address: string;
    rating: number | null;
    reviewCount: number | null;
  }) => void;
  onPlaceClear: () => void;
  disabled?: boolean;
  /**
   * `prominent`: the first and only action of the page (the feature intro's
   * band) — a tall field, drawn as focused, named by a visible label.
   */
  variant?: "default" | "prominent";
  /** With `prominent`: the id the visible label points to. */
  inputId?: string;
  /** With `prominent`: the id of the help line under the field. */
  describedBy?: string;
}

export function GooglePlaceSearch({
  selectedPlace,
  onPlaceSelect,
  onPlaceClear,
  disabled = false,
  variant = "default",
  inputId,
  describedBy,
}: GooglePlaceSearchProps) {
  const isProminent = variant === "prominent";
  const controlsDisabled = useControlsDisabled();
  const t = useTranslations("dashboard.settings.reviewBooster");
  const tc = useTranslations("common");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSearch = useCallback(async (searchQuery: string) => {
    if (searchQuery.length < 2) {
      setResults([]);
      setIsOpen(false);
      return;
    }

    setIsSearching(true);
    try {
      const response = await searchGooglePlaces(searchQuery);
      if (response.results) {
        setResults(response.results);
        setIsOpen(response.results.length > 0);
      }
    } catch (error) {
      console.error("Error searching places:", error);
    } finally {
      setIsSearching(false);
    }
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setQuery(value);

    // Debounce search
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }
    debounceRef.current = setTimeout(() => {
      handleSearch(value);
    }, 300);
  };

  const handleSelectPlace = async (place: PlaceSearchResult) => {
    setIsLoadingDetails(true);
    setIsOpen(false);
    setQuery("");

    try {
      // Fetch full details including reviews
      const response = await fetchGooglePlaceDetails(place.placeId);
      if (response.details) {
        onPlaceSelect({
          placeId: response.details.placeId,
          name: response.details.name,
          address: response.details.address,
          rating: response.details.rating,
          reviewCount: response.details.reviewCount,
        });
      } else {
        // Fallback to search result data
        onPlaceSelect({
          placeId: place.placeId,
          name: place.name,
          address: place.address,
          rating: place.rating || null,
          reviewCount: place.reviewCount || null,
        });
      }
    } catch (error) {
      console.error("Error fetching place details:", error);
      // Fallback to search result data
      onPlaceSelect({
        placeId: place.placeId,
        name: place.name,
        address: place.address,
        rating: place.rating || null,
        reviewCount: place.reviewCount || null,
      });
    } finally {
      setIsLoadingDetails(false);
    }
  };

  // If a place is already selected, show the selected place card
  if (selectedPlace.placeId) {
    return (
      <div className="min-w-0 corner-m bg-muted p-xl">
        <div className="flex min-w-0 flex-col gap-l @md/section:flex-row @md/section:items-start @md/section:justify-between @md/section:gap-xl">
          <div className="flex min-w-0 items-start gap-l">
            <div aria-hidden="true" className={cn(
              "flex h-10 w-10 items-center justify-center flex-shrink-0",
              "corner-full",
              "bg-muted",
            )}>
              <StoreIcon className="h-5 w-5 text-foreground" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-m">
                <p className="min-w-0 font-medium break-words">{selectedPlace.name}</p>
                <div aria-hidden="true" className={cn(
                  "flex h-5 w-5 items-center justify-center flex-shrink-0",
                  "corner-full",
                  "bg-success/10",
                )}>
                  <Check className="h-3 w-3 text-success" />
                </div>
              </div>
              <p className="text-body-m text-muted-foreground break-words">{selectedPlace.address}</p>
              {selectedPlace.rating && (
                <div className="mt-xs flex min-w-0 items-center gap-m">
                  <div className="flex shrink-0 items-center gap-xs">
                    <StarIcon className="h-4 w-4 shrink-0 fill-rating text-rating" />
                    <span className="text-body-m font-medium">{selectedPlace.rating.toFixed(1)}</span>
                  </div>
                  {selectedPlace.reviewCount && (
                    <span className="min-w-0 truncate text-body-m text-muted-foreground">
                      ({selectedPlace.reviewCount} {t("reviews")})
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
          <Button
            variant="outline"
            onClick={onPlaceClear}
            disabled={disabled}
            className="w-full flex-shrink-0 @md/section:w-fit"
          >
            {t("changePlace")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-w-0">
      <div className="relative">
        <SearchIcon
          aria-hidden="true"
          className={cn(
            "absolute top-1/2 -translate-y-1/2",
            isProminent
              ? "text-primary-ink left-[18px] z-10 size-5"
              : "left-3 h-4 w-4 text-muted-foreground",
          )}
        />
        <Input
          ref={inputRef}
          id={inputId}
          type="text"
          aria-label={inputId ? undefined : t("searchPlace")}
          aria-describedby={describedBy}
          placeholder={isProminent ? t("intro.searchPlaceholder") : t("searchPlaceholder")}
          value={query}
          onChange={handleInputChange}
          onFocus={() => results.length > 0 && setIsOpen(true)}
          disabled={disabled || isLoadingDetails}
          // The insets clear the search icon, the reset button and the key
          // hint, which sit at fixed positions: they stay in pixels. The
          // prominent field's thicker edge eats into its inset, so the text
          // starts where the plain field's does.
          className={cn(
            "pl-10 pr-10",
            isProminent &&
              "bg-card dark:bg-card h-14 edge-m border-primary pl-[calc(--spacing(10)+var(--border-s)-var(--border-m))] text-body-l sm:text-body-l *:h-full *:text-ellipsis @min-[40rem]/feature:pr-40",
          )}
        />
        {isProminent && !query && !isSearching && !isLoadingDetails && (
          <Kbd
            aria-hidden="true"
            className={cn(
              "absolute top-1/2 right-2 hidden",
              "px-m py-s",
              "font-body text-body-s whitespace-nowrap",
              "pointer-events-none -translate-y-1/2",
              "@min-[40rem]/feature:inline-flex",
            )}
          >
            {t("intro.searchKeyHint")}
          </Kbd>
        )}
        {(isSearching || isLoadingDetails) && (
          <Spinner className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        )}
        {query && !isSearching && !isLoadingDetails && (
          <button disabled={controlsDisabled}
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
              setIsOpen(false);
            }}
            aria-label={tc("reset")}
            className="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center corner-s text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Dropdown results */}
      {isOpen && results.length > 0 && (
        <div
          ref={dropdownRef}
          className={cn(
            "absolute z-50 w-full min-w-0",
            "mt-xs corner-l edge-s",
            "bg-card shadow-raised",
          )}
        >
          <ul className="py-xs">
            {results.map((place) => (
              <li key={place.placeId}>
                <button disabled={controlsDisabled}
                  type="button"
                  onClick={() => handleSelectPlace(place)}
                  className={cn(
                    "w-full",
                    "px-xl py-l",
                    "text-left",
                    "transition-colors outline-none",
                    "hover:bg-well-hover focus-visible:bg-well-hover",
                  )}
                >
                  <div className="flex min-w-0 items-start gap-l">
                    {place.photoUrl ? (
                      <div className="relative h-12 w-12 flex-shrink-0 overflow-hidden corner-m bg-muted">
                        <Image
                          src={place.photoUrl}
                          alt=""
                          fill
                          className="object-cover"
                          unoptimized
                        />
                      </div>
                    ) : (
                      <div className={cn(
                        "flex h-12 w-12 items-center justify-center flex-shrink-0",
                        "corner-m",
                        "bg-muted",
                      )}>
                        <StoreIcon className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{place.name}</p>
                      <p className="text-body-m text-muted-foreground truncate">{place.address}</p>
                      {place.rating && (
                        <div className="mt-xs flex min-w-0 items-center gap-xs">
                          <StarIcon className="h-3.5 w-3.5 shrink-0 fill-rating text-rating" />
                          <span className="text-body-s">{place.rating.toFixed(1)}</span>
                          {place.reviewCount && (
                            <span className="min-w-0 truncate text-body-s text-muted-foreground">
                              ({place.reviewCount})
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* No results message */}
      {isOpen && results.length === 0 && query.length >= 2 && !isSearching && (
        <div
          ref={dropdownRef}
          className={cn(
            "absolute z-50 w-full",
            "mt-xs corner-l edge-s p-xl",
            "bg-card shadow-raised",
          )}
        >
          <p className="text-body-m text-muted-foreground text-center">{t("noResults")}</p>
        </div>
      )}
    </div>
  );
}
