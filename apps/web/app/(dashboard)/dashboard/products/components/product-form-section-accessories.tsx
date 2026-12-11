'use client';

import { useTranslations } from 'next-intl';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@louez/ui';
import { FieldError } from '@louez/ui/components/field';
import { PuzzleIcon } from '@louez/ui/icons';

import {
  AccessoriesEmptyIntro,
  AccessoriesSelector,
} from '@/components/dashboard/accessories-selector';
import { getFieldError } from '@/hooks/form/form-context';

import type { ProductAccessoryLinkInput } from '@louez/validations';

import type { AvailableAccessory, ProductFormComponentApi } from '../types';
import { ProductFormCardNumber } from './product-form-card-number';

interface ProductFormSectionAccessoriesProps {
  form: ProductFormComponentApi;
  availableAccessories: AvailableAccessory[];
  currency: string;
  disabled?: boolean;
  /**
   * The section is a tab of its own (the product page): with no accessory,
   * a centred empty state whose sentence is the section's description, so the
   * description above it is left out.
   */
  asTab?: boolean;
}

export function ProductFormSectionAccessories({
  form,
  availableAccessories,
  currency,
  disabled,
  asTab = false,
}: ProductFormSectionAccessoriesProps) {
  const t = useTranslations('dashboard.products.form');

  const header = (showDescription: boolean) => (
    <CardHeader>
      <CardTitle className="flex items-center gap-m">
        <ProductFormCardNumber value={4} />
        {t('accessories')}
      </CardTitle>
      {/* What they are and when the customer sees them, in one sentence. */}
      {showDescription ? <CardDescription>{t('accessoriesDescription')}</CardDescription> : null}
    </CardHeader>
  );

  if (availableAccessories.length === 0) {
    return (
      <Card>
        {header(!asTab)}
        <CardContent>
          {asTab ? (
            <AccessoriesEmptyIntro
              title={t('noAccessoriesAvailable')}
              description={t('noAccessoriesHint')}
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-[calc(var(--space-xxl)*4/3)] text-center">
              <div className="bg-muted mb-l corner-full p-l">
                <PuzzleIcon className="text-muted-foreground h-6 w-6" />
              </div>
              <p className="text-body-m font-medium">{t('noAccessoriesAvailable')}</p>
              <p className="text-muted-foreground mt-xs max-w-[260px] text-body-m">
                {t('noAccessoriesHint')}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <form.Field name="accessories">
      {(field) => {
        const links: ProductAccessoryLinkInput[] = field.state.value || [];
        // Links to products no longer offered are not shown: count those listed.
        const shownCount = links.filter((link) =>
          availableAccessories.some((product) => product.id === link.accessoryId),
        ).length;

        return (
          <Card>
            {header(!asTab || shownCount > 0)}
            <CardContent>
              <AccessoriesSelector
                availableProducts={availableAccessories}
                value={links}
                onChange={field.handleChange}
                currency={currency}
                disabled={disabled}
                emptyPresentation={asTab ? 'page' : 'line'}
              />
              {field.state.meta.errors.length > 0 && (
                <FieldError className="font-medium">
                  {getFieldError(field.state.meta.errors[0])}
                </FieldError>
              )}
            </CardContent>
          </Card>
        );
      }}
    </form.Field>
  );
}
