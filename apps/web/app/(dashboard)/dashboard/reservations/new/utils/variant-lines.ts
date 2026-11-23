import type {
  CombinationAvailability,
  ProductAvailability,
} from '@louez/types';
import {
  DEFAULT_COMBINATION_KEY,
  buildCombinationKey,
  canonicalizeAttributes,
  getDeterministicCombinationSortValue,
  getSelectionCapacity,
  getSelectionMode,
  getTotalAvailableForSelection,
} from '@louez/utils';
import type { StockQuantityLimit } from '@louez/utils';

import type { Product, SelectedProduct } from '../types';

export interface LineQuantityConstraints {
  lineMaxQuantity: StockQuantityLimit;
  selectionCapacity: number;
  selectionMode: 'none' | 'partial' | 'full';
  hasBookingAttributes: boolean;
}

export type ReservedByProductCombination = Map<string, number>;

function getSortedAxes(product: Product) {
  return (product.bookingAttributeAxes || [])
    .slice()
    .sort((a, b) => a.position - b.position);
}

export function getProductCombinationAvailabilityKey(
  productId: string,
  combinationKey: string | null | undefined,
) {
  return `${productId}:${combinationKey || DEFAULT_COMBINATION_KEY}`;
}

export function buildProductCombinations(
  product: Product,
  reservedByCombination: ReservedByProductCombination = new Map(),
  hasSelectedPeriod = false,
  periodProductAvailability?: ProductAvailability,
): CombinationAvailability[] {
  if (hasSelectedPeriod && periodProductAvailability?.combinations) {
    return periodProductAvailability.combinations;
  }

  const bookingAttributeAxes = getSortedAxes(product);
  const byCombination = new Map<
    string,
    { selectedAttributes: Record<string, string>; totalQuantity: number }
  >();

  for (const unit of product.units || []) {
    if ((unit.lifecycleStatus || 'active') !== 'active') {
      continue;
    }
    if (unit.inDowntimeNow) {
      continue;
    }

    const selectedAttributes = canonicalizeAttributes(
      bookingAttributeAxes,
      unit.attributes || undefined,
    );
    const combinationKey = buildCombinationKey(
      bookingAttributeAxes,
      selectedAttributes,
    );
    const current = byCombination.get(combinationKey);

    if (!current) {
      byCombination.set(combinationKey, {
        selectedAttributes,
        totalQuantity: 1,
      });
      continue;
    }

    current.totalQuantity += 1;
    byCombination.set(combinationKey, current);
  }

  return [...byCombination.entries()]
    .map(([combinationKey, value]) => {
      const reservedQuantity =
        reservedByCombination.get(
          getProductCombinationAvailabilityKey(product.id, combinationKey),
        ) || 0;
      const availableQuantity = Math.max(
        0,
        value.totalQuantity - reservedQuantity,
      );

      return {
        combinationKey,
        selectedAttributes: value.selectedAttributes,
        availableQuantity,
        totalQuantity: value.totalQuantity,
        reservedQuantity,
        status:
          availableQuantity === 0
            ? ('unavailable' as const)
            : availableQuantity < value.totalQuantity
              ? ('limited' as const)
              : ('available' as const),
      };
    })
    .sort((a, b) => {
      const sortA = getDeterministicCombinationSortValue(
        bookingAttributeAxes,
        a.selectedAttributes,
      );
      const sortB = getDeterministicCombinationSortValue(
        bookingAttributeAxes,
        b.selectedAttributes,
      );
      return sortA.localeCompare(sortB, 'en');
    });
}

function getTrackedPoolCapacity(
  product: Product,
  combinations: CombinationAvailability[],
  periodProductAvailability?: ProductAvailability,
) {
  if (!product.trackUnits) {
    return Math.max(0, product.quantity);
  }

  if (periodProductAvailability) {
    return Math.max(0, periodProductAvailability.availableQuantity ?? 0);
  }

  if (combinations.length === 0) {
    return Math.max(0, product.quantity);
  }

  return combinations.reduce((sum, combination) => {
    return sum + Math.max(0, combination.availableQuantity || 0);
  }, 0);
}

function getProductSelectableQuantity(product: Product) {
  if (!product.trackUnits) {
    if (product.stockKind === 'untracked') {
      return null;
    }
    return Math.max(0, product.quantity);
  }

  const activeUnits = (product.units || []).filter(
    (unit) => (unit.lifecycleStatus || 'active') === 'active',
  );

  return Math.max(0, activeUnits.length || product.quantity);
}

export interface AxisValueOption {
  value: string;
  /** Units of this value this line can still take, after the form's other lines. */
  available: number;
  /** Every unit of this value is taken by other reservations over the period. */
  reserved: boolean;
}

const sameOtherAxes = (
  axisKey: string,
  attributes: Record<string, string> | undefined,
  selected: Record<string, string> | undefined,
) =>
  Object.entries(selected ?? {}).every(
    ([key, value]) => key === axisKey || !value || !attributes?.[key] || attributes[key] === value,
  );

/**
 * Every value of one booking axis, as the line's picker lists it: the full
 * list, reserved values included, each with what is left for this line once
 * the form's other lines are served. Values are matched within the line's
 * other chosen axes, so a product with several axes narrows as it is filled.
 */
export function getAxisValueOptions(
  product: Product,
  axisKey: string,
  line: SelectedProduct,
  productLines: SelectedProduct[],
  combinations: CombinationAvailability[],
): AxisValueOption[] {
  const values = new Set<string>();
  const addValue = (raw: string | undefined) => {
    if (raw?.trim()) values.add(raw.trim());
  };

  for (const unit of product.units || []) {
    if ((unit.lifecycleStatus || 'active') === 'active') {
      addValue(unit.attributes?.[axisKey]);
    }
  }
  for (const combination of combinations) {
    addValue(combination.selectedAttributes?.[axisKey]);
  }
  for (const productLine of productLines) {
    addValue(productLine.selectedAttributes?.[axisKey]);
  }

  return [...values]
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((value) => {
      const periodAvailable = combinations
        .filter(
          (combination) =>
            combination.selectedAttributes?.[axisKey]?.trim() === value &&
            sameOtherAxes(axisKey, combination.selectedAttributes, line.selectedAttributes),
        )
        .reduce((sum, combination) => sum + Math.max(0, combination.availableQuantity || 0), 0);
      const usedByOtherLines = productLines
        .filter(
          (other) =>
            other.lineId !== line.lineId &&
            other.selectedAttributes?.[axisKey]?.trim() === value &&
            sameOtherAxes(axisKey, other.selectedAttributes, line.selectedAttributes),
        )
        .reduce((sum, other) => sum + other.quantity, 0);

      return {
        value,
        available: Math.max(0, periodAvailable - usedByOtherLines),
        reserved: periodAvailable === 0,
      };
    });
}

export function getLineQuantityConstraints(
  product: Product,
  line: SelectedProduct,
  productLines: SelectedProduct[],
  reservedQuantity = 0,
  reservedByCombination: ReservedByProductCombination = new Map(),
  hasSelectedPeriod = false,
  periodProductAvailability?: ProductAvailability,
): LineQuantityConstraints {
  const bookingAttributeAxes = getSortedAxes(product);
  const hasBookingAttributes =
    product.trackUnits && bookingAttributeAxes.length > 0;
  const combinations = buildProductCombinations(
    product,
    reservedByCombination,
    hasSelectedPeriod,
    periodProductAvailability,
  );

  const otherLines = productLines.filter((item) => item.lineId !== line.lineId);
  const otherProductQuantity = otherLines.reduce(
    (sum, item) => sum + item.quantity,
    0,
  );

  const productCapacity: StockQuantityLimit = product.trackUnits
    ? getTrackedPoolCapacity(product, combinations, periodProductAvailability)
    : product.stockKind === 'untracked'
      ? null
    : Math.max(
        0,
        periodProductAvailability?.availableQuantity ??
          product.quantity - reservedQuantity,
      );
  const productSelectableQuantity = getProductSelectableQuantity(product);
  const remainingSelectableQuantity =
    productSelectableQuantity === null
      ? null
      : Math.max(0, productSelectableQuantity - otherProductQuantity);

  if (!hasBookingAttributes) {
    return {
      lineMaxQuantity: remainingSelectableQuantity,
      selectionCapacity: productCapacity ?? 0,
      selectionMode: 'none',
      hasBookingAttributes: false,
    };
  }

  const normalizedSelectedAttributes = canonicalizeAttributes(
    bookingAttributeAxes,
    line.selectedAttributes,
  );
  const selection = getSelectionCapacity(
    bookingAttributeAxes,
    combinations,
    normalizedSelectedAttributes,
  );

  let selectionCapacity = selection.capacity;

  if (selection.mode === 'full') {
    const lineCombinationKey = buildCombinationKey(
      bookingAttributeAxes,
      normalizedSelectedAttributes,
    );
    const sameCombinationUsedByOthers = otherLines.reduce((sum, otherLine) => {
      const otherAttributes = canonicalizeAttributes(
        bookingAttributeAxes,
        otherLine.selectedAttributes,
      );
      if (getSelectionMode(bookingAttributeAxes, otherAttributes) !== 'full') {
        return sum;
      }

      const otherCombinationKey = buildCombinationKey(
        bookingAttributeAxes,
        otherAttributes,
      );
      if (otherCombinationKey !== lineCombinationKey) {
        return sum;
      }

      return sum + otherLine.quantity;
    }, 0);

    const exactCapacity = getTotalAvailableForSelection(
      combinations,
      normalizedSelectedAttributes,
    );
    selectionCapacity = Math.max(
      0,
      exactCapacity - sameCombinationUsedByOthers,
    );
  }

  return {
    lineMaxQuantity: Math.max(
      0,
      Math.min(remainingSelectableQuantity ?? 0, selectionCapacity),
    ),
    selectionCapacity,
    selectionMode: selection.mode,
    hasBookingAttributes: true,
  };
}
