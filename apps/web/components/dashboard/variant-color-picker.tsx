'use client';

import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  Button,
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@louez/ui';
import { cn } from '@louez/utils';

import { ColorAreaPicker } from '@/components/shared/color-area-picker';

const COLOR_SUGGESTIONS = [
  '#171717',
  '#FAFAFA',
  '#6B7280',
  '#EF4444',
  '#F97316',
  '#EAB308',
  '#22C55E',
  '#3B82F6',
  '#8B5CF6',
  '#EC4899',
  '#92400E',
  '#D6C7A1',
] as const;

const normalizeHexColor = (value: string) => {
  const normalized = value.startsWith('#') ? value : `#${value}`;
  return normalized.toUpperCase();
};

export const VariantColorPicker = ({
  value,
  onChange,
  disabled = false,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) => {
  const t = useTranslations('dashboard.products.form.unitTracking');
  const normalizedValue = normalizeHexColor(value);
  // The code is typed in the shared picker's field (HEX, RGB, HSL or HSB).
  const displayedColor = normalizedValue;
  const selectColor = (nextColor: string) => onChange(normalizeHexColor(nextColor));

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="icon"
            className={cn('shrink-0 corner-full', className)}
            disabled={disabled}
            aria-label={t('chooseColor')}
          />
        }
      >
        <span
          className="size-6 corner-full edge-s border-black/10 dark:border-white/15"
          style={{ backgroundColor: normalizedValue }}
        />
      </PopoverTrigger>
      <PopoverContent
        side="left"
        align="start"
        sideOffset={10}
        className="w-80 *:p-l!"
      >
        <div className="space-y-xl">
          <div className="flex items-start justify-between gap-l">
            <div className="min-w-0 space-y-xs">
              <PopoverTitle className="text-body-m">
                {t('presets.color.label')}
              </PopoverTitle>
              <PopoverDescription className="text-body-s">
                {t('colorPickerDescription')}
              </PopoverDescription>
            </div>
            <span
              className="size-9 shrink-0 corner-m edge-s border-black/10 dark:border-white/15"
              style={{ backgroundColor: displayedColor }}
            />
          </div>

          <ColorAreaPicker
            value={displayedColor}
            onChange={selectColor}
            disabled={disabled}
          />

          <div className="space-y-m">
            <p className="text-muted-foreground text-body-s font-medium">
              {t('presetSuggestions')}
            </p>
            <div className="grid grid-cols-6 gap-s">
              {COLOR_SUGGESTIONS.map((color) => {
                const selected = color === displayedColor;
                return (
                  <button
                    key={color}
                    type="button"
                    className="ring-ring relative aspect-square corner-s edge-s border-black/10 outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-offset-2 dark:border-white/15"
                    style={{ backgroundColor: color }}
                    onClick={() => selectColor(color)}
                    aria-label={color}
                    aria-pressed={selected}
                    disabled={disabled}
                  >
                    {selected && (
                      <Check
                        className={cn(
                          'absolute inset-0 m-auto size-3.5',
                          color === '#FAFAFA' || color === '#D6C7A1'
                            ? 'text-black'
                            : 'text-white',
                        )}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
};
