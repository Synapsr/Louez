import { inArray } from 'drizzle-orm';

import { db, productsTulip, type Transaction } from '@louez/db';

import type {
  ResolvedTulipItemInput,
  TulipCoverageResolution,
  TulipCoverageSummary,
  TulipItemInput,
} from './contracts-types';

/** A read of the database, or of a write's transaction. */
type MappingReader = typeof db | Transaction;

async function getTulipMappingMap(
  productIds: string[],
  executor: MappingReader,
): Promise<Map<string, { tulipProductId: string }>> {
  if (productIds.length === 0) {
    return new Map();
  }

  const mappings = await executor.query.productsTulip.findMany({
    where: inArray(productsTulip.productId, productIds),
    columns: {
      productId: true,
      tulipProductId: true,
    },
  });

  return new Map(
    mappings.map((mapping) => [
      mapping.productId,
      {
        tulipProductId: mapping.tulipProductId,
      },
    ]),
  );
}

function getCoverageSummary(
  sourceItems: TulipItemInput[],
  insuredItems: ResolvedTulipItemInput[],
): TulipCoverageSummary {
  const sourceProductIds = new Set(sourceItems.map((item) => item.productId));
  const insuredProductIds = new Set(insuredItems.map((item) => item.productId));

  return {
    insuredProductCount: insuredProductIds.size,
    uninsuredProductCount: Math.max(sourceProductIds.size - insuredProductIds.size, 0),
    insuredProductIds: Array.from(insuredProductIds),
  };
}

export async function resolveTulipCoverage(
  items: TulipItemInput[],
  executor: MappingReader = db,
): Promise<TulipCoverageResolution> {
  if (items.length === 0) {
    return {
      insuredItems: [],
      insuredProductCount: 0,
      uninsuredProductCount: 0,
      insuredProductIds: [],
    };
  }

  const productIds = [...new Set(items.map((item) => item.productId))];
  const mappingMap = await getTulipMappingMap(productIds, executor);

  const insuredItems: ResolvedTulipItemInput[] = [];
  for (const item of items) {
    const mapping = mappingMap.get(item.productId);
    if (!mapping?.tulipProductId) {
      continue;
    }

    insuredItems.push({
      productId: item.productId,
      tulipProductId: mapping.tulipProductId,
      quantity: item.quantity,
    });
  }

  return {
    insuredItems,
    ...getCoverageSummary(items, insuredItems),
  };
}

export async function getTulipCoverageSummary(
  items: TulipItemInput[],
  executor: MappingReader = db,
): Promise<TulipCoverageSummary> {
  const coverage = await resolveTulipCoverage(items, executor);
  return {
    insuredProductCount: coverage.insuredProductCount,
    uninsuredProductCount: coverage.uninsuredProductCount,
    insuredProductIds: coverage.insuredProductIds,
  };
}
