'use client';

import { useEffect, useState } from 'react';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

import { Plus, Users } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useDebouncedCallback } from 'use-debounce';

import { Button } from '@louez/ui';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@louez/ui';

import { SearchInput } from '@/components/ui/search-input';

import { CustomersActiveFilters } from './customers-active-filters';
import { CustomersFiltersSheet } from './customers-filters-sheet';
import { CustomersMoreFilters } from './customers-more-filters';
import { CUSTOMER_LIST_FILTER_KEYS } from './util.customer-list';

interface CustomersFiltersProps {
  totalCount: number;
  /** Customers matching the filters, shown instead of the total once something narrows the list. */
  filteredCount?: number | null;
  /** Landing demos: filters held in local state instead of the URL. */
  localFilters?: {
    value: CustomersFilterValue;
    onChange: (value: CustomersFilterValue) => void;
  };
  readOnly?: boolean;
}

export type CustomersFilterValue = {
  search: string;
  type: string;
  sort: string;
};

const MORE_FILTER_KEYS = ['source', 'channel', 'createdFrom', 'createdTo'] as const;

export const CustomersFilters = ({
  totalCount,
  filteredCount = null,
  localFilters,
  readOnly = false,
}: CustomersFiltersProps) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations('dashboard.customers');
  const tCommon = useTranslations('common');
  const format = useFormatter();

  const currentType = localFilters?.value.type ?? (searchParams.get('type') || 'all');
  const currentSort = localFilters?.value.sort ?? (searchParams.get('sort') || 'recent');
  const currentSearch = localFilters?.value.search ?? (searchParams.get('search') || '');
  const [searchQuery, setSearchQuery] = useState(currentSearch);

  useEffect(() => {
    setSearchQuery(currentSearch);
  }, [currentSearch]);

  const typeOptions = [
    { value: 'all', label: t('filter.all') },
    { value: 'individual', label: t('customerType.individual') },
    { value: 'business', label: t('customerType.business') },
  ];

  const sortOptions = [
    { value: 'recent', label: t('sort.recent') },
    { value: 'name', label: t('sort.name') },
    { value: 'reservations', label: t('sort.reservations') },
    { value: 'spent', label: t('sort.spent') },
  ];

  const handleSearch = useDebouncedCallback((term: string) => {
    const params = new URLSearchParams(searchParams);
    if (term) {
      params.set('search', term);
    } else {
      params.delete('search');
    }
    params.delete('page');
    router.push(`?${params.toString()}`);
  }, 300);

  const updateSearchQuery = (term: string) => {
    if (localFilters) {
      localFilters.onChange({ ...localFilters.value, search: term });
      return;
    }
    setSearchQuery(term);
    handleSearch(term);
  };

  const clearSearchQuery = () => {
    if (localFilters) {
      localFilters.onChange({ ...localFilters.value, search: '' });
      return;
    }
    setSearchQuery('');
    handleSearch.cancel();

    const params = new URLSearchParams(searchParams);
    params.delete('search');
    params.delete('page');
    router.push(`?${params.toString()}`);
  };

  const handleSortChange = (value: string | null) => {
    if (value === null) return;
    if (localFilters) {
      localFilters.onChange({ ...localFilters.value, sort: value });
      return;
    }
    const params = new URLSearchParams(searchParams);
    if (value && value !== 'recent') {
      params.set('sort', value);
    } else {
      params.delete('sort');
    }
    params.delete('page');
    router.push(`?${params.toString()}`);
  };

  const handleTypeChange = (value: string | null) => {
    if (value === null) return;
    if (localFilters) {
      localFilters.onChange({ ...localFilters.value, type: value });
      return;
    }
    const params = new URLSearchParams(searchParams);
    if (value && value !== 'all') {
      params.set('type', value);
    } else {
      params.delete('type');
    }
    params.delete('page');
    router.push(`?${params.toString()}`);
  };

  const moreFilters = {
    source: searchParams.get('source') ?? '',
    channel: searchParams.get('channel') ?? '',
    createdFrom: searchParams.get('createdFrom') ?? '',
    createdTo: searchParams.get('createdTo') ?? '',
  };

  const setParams = (changes: Record<string, string>) => {
    const params = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete('page');
    router.push(`?${params.toString()}`);
  };

  const moreFiltersCount = Object.values(moreFilters).filter(Boolean).length;
  const sheetActiveCount = (currentType !== 'all' ? 1 : 0) + (localFilters ? 0 : moreFiltersCount);

  // The sheet's reset brings back everything it holds; the search stays.
  const resetSheet = () => {
    if (localFilters) {
      localFilters.onChange({ ...localFilters.value, type: 'all', sort: 'recent' });
      return;
    }
    setParams({
      type: '',
      sort: '',
      ...Object.fromEntries(MORE_FILTER_KEYS.map((key) => [key, ''])),
    });
  };

  const formatDay = (day: string) =>
    format.dateTime(new Date(`${day}T00:00:00`), { dateStyle: 'medium' });

  const activeFilters = [
    moreFilters.createdFrom && {
      key: 'createdFrom',
      label: t('filter.from', { date: formatDay(moreFilters.createdFrom) }),
    },
    moreFilters.createdTo && {
      key: 'createdTo',
      label: t('filter.to', { date: formatDay(moreFilters.createdTo) }),
    },
    moreFilters.source && { key: 'source', label: t(`sources.${moreFilters.source}`) },
    moreFilters.channel && { key: 'channel', label: t(`channels.${moreFilters.channel}`) },
  ].filter((filter): filter is { key: string; label: string } => Boolean(filter));

  // The bar follows the room the page gets (sidebar open or folded): one row
  // when everything fits; else the count and "Ajouter" above, the search and
  // the filters below; narrower still, type and sort go in the "Filtres" sheet.
  return (
    <div className="@container/toolbar space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2">
        <div className="text-muted-foreground order-2 flex items-center gap-2 whitespace-nowrap sm:order-1 sm:me-auto">
          <Users className="h-4 w-4" />
          <span className="text-sm">
            {t('customerCount', { count: filteredCount ?? totalCount })}
          </span>
        </div>

        <div className="order-1 flex min-w-0 items-center gap-2 sm:order-3 sm:basis-full @[58rem]/toolbar:basis-auto">
          <div
            className="relative min-w-0 flex-1 @[58rem]/toolbar:flex-none"
            onClickCapture={(event) => {
              // The shared search addons focus the input on click. Keep local previews focus-free.
              if (!readOnly || !(event.target instanceof Element)) return;
              if (!event.target.closest('[data-slot="input-group-addon"]')) return;
              event.preventDefault();
              event.stopPropagation();
              if (event.target.closest('button')) clearSearchQuery();
            }}
          >
            <SearchInput
              data-demo-target="customers-search"
              autoFocus={false}
              enableShortcut={!readOnly}
              placeholder={t('searchCustomers')}
              groupClassName="w-full max-sm:min-h-11 @[58rem]/toolbar:w-[250px]"
              value={localFilters ? currentSearch : searchQuery}
              onChange={(event) => updateSearchQuery(event.target.value)}
              onClear={clearSearchQuery}
              clearLabel={t('clearSearch')}
            />
          </div>

          {/* A phone, or a page too narrow for the selects, gets one "Filtres" sheet. */}
          <div className="@[42rem]/toolbar:hidden">
            <CustomersFiltersSheet
              typeOptions={typeOptions}
              type={currentType}
              onTypeChange={handleTypeChange}
              sortOptions={sortOptions}
              sort={currentSort}
              onSortChange={handleSortChange}
              moreFilters={localFilters ? undefined : { value: moreFilters, onChange: setParams }}
              activeCount={sheetActiveCount}
              onReset={resetSheet}
              readOnly={readOnly}
            />
          </div>

          <div className="hidden @[42rem]/toolbar:contents">
            <Select
              modal={!readOnly}
              value={currentType}
              onValueChange={handleTypeChange}
            >
              <SelectTrigger className="w-[150px] shrink-0">
                <SelectValue placeholder={t('filter.type')}>
                  {typeOptions.find((o) => o.value === currentType)?.label}
                </SelectValue>
              </SelectTrigger>
              <SelectContent finalFocus={readOnly ? false : undefined}>
                {typeOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value} label={option.label}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              modal={!readOnly}
              value={currentSort}
              onValueChange={handleSortChange}
            >
              <SelectTrigger className="w-[180px] shrink-0">
                <SelectValue placeholder={t('sort.sortBy')}>
                  {sortOptions.find((o) => o.value === currentSort)?.label}
                </SelectValue>
              </SelectTrigger>
              <SelectContent finalFocus={readOnly ? false : undefined}>
                {sortOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value} label={option.label}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* The advanced filters live in the URL: the landing demos keep to search, type and sort. */}
            {!localFilters && <CustomersMoreFilters value={moreFilters} onChange={setParams} />}
          </div>
        </div>

        {/* "Ajouter" is the tab bar's "+" on a phone. */}
        <Button
          className="hidden shrink-0 sm:order-2 sm:inline-flex @[58rem]/toolbar:order-4"
          disabled={readOnly}
          render={readOnly ? undefined : <Link href="/dashboard/customers/new?source=customers_page" />}
        >
          <Plus className="mr-2 h-4 w-4" />
          {tCommon('add')}
        </Button>
      </div>
      {!localFilters && (
        <CustomersActiveFilters
          filters={activeFilters}
          onRemove={(key) => setParams({ [key]: '' })}
          // Same reach as the no-results page's reset: the type narrows too.
          onReset={() =>
            setParams(Object.fromEntries(CUSTOMER_LIST_FILTER_KEYS.map((key) => [key, ''])))
          }
        />
      )}
    </div>
  );
};
