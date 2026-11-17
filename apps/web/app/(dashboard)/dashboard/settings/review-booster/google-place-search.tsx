"use client";

import { useControlsDisabled } from "@louez/ui";

import { useState, useCallback, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { SearchIcon, StarIcon, StoreIcon } from "@louez/ui/icons";
import { X, Check } from "lucide-react";
import { Input, Spinner } from "@louez/ui";
import { Button } from "@louez/ui";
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
}

export function GooglePlaceSearch({
  selectedPlace,
  onPlaceSelect,
  onPlaceClear,
  disabled = false,
}: GooglePlaceSearchProps) {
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
      <div className="min-w-0 rounded-lg bg-well p-4">
        <div className="flex min-w-0 flex-col gap-3 @md/section:flex-row @md/section:items-start @md/section:justify-between @md/section:gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <div aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 flex-shrink-0">
              <StoreIcon className="h-5 w-5 text-primary-ink" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <p className="min-w-0 font-medium break-words">{selectedPlace.name}</p>
                <div aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full bg-success/10 flex-shrink-0">
                  <Check className="h-3 w-3 text-success" />
                </div>
              </div>
              <p className="text-sm text-muted-foreground break-words">{selectedPlace.address}</p>
              {selectedPlace.rating && (
                <div className="mt-1 flex min-w-0 items-center gap-2">
                  <div className="flex shrink-0 items-center gap-1">
                    <StarIcon className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />
                    <span className="text-sm font-medium">{selectedPlace.rating.toFixed(1)}</span>
                  </div>
                  {selectedPlace.reviewCount && (
                    <span className="min-w-0 truncate text-sm text-muted-foreground">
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
        <SearchIcon aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          type="text"
          aria-label={t("searchPlace")}
          placeholder={t("searchPlaceholder")}
          value={query}
          onChange={handleInputChange}
          onFocus={() => results.length > 0 && setIsOpen(true)}
          disabled={disabled || isLoadingDetails}
          className="pl-10 pr-10"
        />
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
            className="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Dropdown results */}
      {isOpen && results.length > 0 && (
        <div
          ref={dropdownRef}
          className="absolute z-50 mt-1 w-full min-w-0 rounded-lg border bg-popover shadow-lg"
        >
          <ul className="py-1">
            {results.map((place) => (
              <li key={place.placeId}>
                <button disabled={controlsDisabled}
                  type="button"
                  onClick={() => handleSelectPlace(place)}
                  className="w-full px-4 py-3 text-left transition-colors outline-none hover:bg-well-hover focus-visible:bg-well-hover"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {place.photoUrl ? (
                      <div className="relative h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg bg-well">
                        <Image
                          src={place.photoUrl}
                          alt=""
                          fill
                          className="object-cover"
                          unoptimized
                        />
                      </div>
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-well flex-shrink-0">
                        <StoreIcon className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{place.name}</p>
                      <p className="text-sm text-muted-foreground truncate">{place.address}</p>
                      {place.rating && (
                        <div className="mt-1 flex min-w-0 items-center gap-1">
                          <StarIcon className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" />
                          <span className="text-xs">{place.rating.toFixed(1)}</span>
                          {place.reviewCount && (
                            <span className="min-w-0 truncate text-xs text-muted-foreground">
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
          className="absolute z-50 mt-1 w-full rounded-lg border bg-popover p-4 shadow-lg"
        >
          <p className="text-sm text-muted-foreground text-center">{t("noResults")}</p>
        </div>
      )}
    </div>
  );
}
