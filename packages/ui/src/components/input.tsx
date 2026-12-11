'use client';

import { useControlsDisabled } from "./disabled-controls-provider";

import type * as React from 'react';

import { Input as InputPrimitive } from '@base-ui/react/input';

import { cn } from '@louez/utils';

type InputProps = Omit<
  InputPrimitive.Props & React.RefAttributes<HTMLInputElement>,
  'size'
> & {
  size?: 'sm' | 'default' | 'lg' | number;
  unstyled?: boolean;
  nativeInput?: boolean;
  /**
   * On a touch screen, grows the control to a 44px target (its border
   * included). No change with a mouse.
   */
  touch?: boolean;
};

function Input({
  className,
  size = 'default',
  unstyled = false,
  nativeInput = false,
  touch = false,
  style,
  ...props
}: InputProps) {
  const controlsDisabled = useControlsDisabled();
  const inputClassName = cn(
    'h-8.5 w-full min-w-0 leading-8.5 [transition:background-color_5000000s_ease-in-out_0s]',
    'rounded-[inherit] px-[calc(--spacing(3)-1px)]',
    'outline-none',
    'placeholder:text-muted-foreground/85',
    size === 'sm' &&
      'h-7.5 px-[calc(--spacing(2.5)-1px)] leading-7.5 sm:h-6.5 sm:leading-6.5',
    size === 'lg' && 'h-9.5 leading-9.5 sm:h-8.5 sm:leading-8.5',
    touch && 'pointer-coarse:h-10.5 pointer-coarse:leading-10.5',
    props.type === 'search' &&
      '[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none [&::-webkit-search-results-button]:appearance-none [&::-webkit-search-results-decoration]:appearance-none',
    props.type === 'file' &&
      'text-muted-foreground file:text-foreground file:me-l file:bg-transparent file:text-body-m file:font-medium',
  );

  return (
    <span
      className={
        cn(
          !unstyled &&
            'border-input bg-background text-foreground ring-ring/24 has-focus-visible:has-aria-invalid:border-destructive/64 has-focus-visible:has-aria-invalid:ring-destructive/16 has-aria-invalid:border-destructive/36 has-focus-visible:border-ring has-autofill:bg-foreground/4 dark:bg-input/32 dark:has-autofill:bg-foreground/8 dark:has-aria-invalid:ring-destructive/24 relative inline-flex w-full corner-m edge-s text-body-l not-dark:bg-clip-padding before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)] has-focus-visible:ring-[3px] has-disabled:opacity-64 has-[:disabled,:focus-visible,[aria-invalid]]:shadow-none sm:text-body-m dark:not-has-disabled:not-has-focus-visible:not-has-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)] in-[.theme-lagon]:before:hidden',
          className,
        ) || undefined
      }
      data-size={size}
      data-touch={touch || undefined}
      data-slot="input-control"
    >
      {nativeInput ? (
        <input
          className={inputClassName}
          data-slot="input"
          size={typeof size === 'number' ? size : undefined}
          style={typeof style === 'function' ? undefined : style}
          {...props}
          disabled={controlsDisabled || props.disabled}
        />
      ) : (
        <InputPrimitive
          className={inputClassName}
          data-slot="input"
          size={typeof size === 'number' ? size : undefined}
          style={style}
          {...props}
          disabled={controlsDisabled || props.disabled}
        />
      )}
    </span>
  );
}

export { Input, type InputProps };
