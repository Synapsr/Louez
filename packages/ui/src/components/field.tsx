"use client";

import {
  type ReactElement,
  type ReactNode,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { cn } from "@louez/utils";

import { Label, type LabelProps } from "./label";

/**
 * One form field: its label, its control, a description and an error, wired
 * together for assistive tech (`htmlFor`, `aria-describedby`, `aria-invalid`).
 * Its own context, not Base UI's Field: no validation here, the form decides
 * what is invalid and passes it in.
 */
interface FieldContextValue {
  controlId: string;
  descriptionId: string;
  errorId: string;
  invalid: boolean;
  disabled: boolean;
  /** The ids of the description and error currently in the DOM, in order. */
  describedBy: string | undefined;
  registerDescription: (id: string) => () => void;
  registerError: (id: string) => () => void;
}

const FieldContext = createContext<FieldContextValue | null>(null);

type FieldProps = useRender.ComponentProps<"div"> & {
  /** Marks the field (label, control, error) as invalid. */
  invalid?: boolean;
  disabled?: boolean;
  /** The control's id; generated when left out. */
  id?: string;
};

function Field({ className, render, invalid = false, disabled = false, id, ...props }: FieldProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const [mountedDescriptionId, setMountedDescriptionId] = useState<string | null>(null);
  const [mountedErrorId, setMountedErrorId] = useState<string | null>(null);

  const registerDescription = useCallback((nextId: string) => {
    setMountedDescriptionId(nextId);
    return () => setMountedDescriptionId((current) => (current === nextId ? null : current));
  }, []);

  const registerError = useCallback((nextId: string) => {
    setMountedErrorId(nextId);
    return () => setMountedErrorId((current) => (current === nextId ? null : current));
  }, []);

  const describedBy =
    [mountedDescriptionId, mountedErrorId].filter((part): part is string => !!part).join(" ") ||
    undefined;

  const context = useMemo<FieldContextValue>(
    () => ({
      controlId,
      descriptionId: `${controlId}-description`,
      errorId: `${controlId}-error`,
      invalid,
      disabled,
      describedBy,
      registerDescription,
      registerError,
    }),
    [controlId, invalid, disabled, describedBy, registerDescription, registerError],
  );

  const defaultProps = {
    className: cn("flex min-w-0 flex-col gap-m", className),
    "data-slot": "field",
    "data-invalid": invalid ? "" : undefined,
    "data-disabled": disabled ? "" : undefined,
  };

  const element = useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });

  return <FieldContext.Provider value={context}>{element}</FieldContext.Provider>;
}

function FieldLabel(props: LabelProps) {
  const field = useContext(FieldContext);

  return (
    <Label
      htmlFor={field?.controlId}
      data-error={field?.invalid || undefined}
      data-field-label=""
      {...props}
    />
  );
}

/**
 * The props a control needs to belong to its field, for controls wired by
 * hand (a Select trigger, a custom picker). Empty outside a `Field`.
 */
function useFieldControlProps(): {
  id: string | undefined;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
} {
  const field = useContext(FieldContext);

  return {
    id: field?.controlId,
    "aria-describedby": field?.describedBy,
    "aria-invalid": field?.invalid ? true : undefined,
  };
}

interface FieldControlProps {
  /** The control, e.g. `<Input />`; it keeps its own `data-slot`. */
  render: useRender.RenderProp;
}

function FieldControl({ render }: FieldControlProps) {
  const field = useContext(FieldContext);
  const controlProps = useFieldControlProps();

  // A control that already points at a hint of its own keeps it, next to the
  // field's.
  const ownDescribedBy = isValidElement<{ "aria-describedby"?: string }>(render)
    ? render.props["aria-describedby"]
    : undefined;
  const describedBy =
    [controlProps["aria-describedby"], ownDescribedBy].filter(Boolean).join(" ") || undefined;

  return useRender({
    defaultTagName: "input",
    props: {
      id: controlProps.id,
      "aria-describedby": describedBy,
      "aria-invalid": controlProps["aria-invalid"],
      disabled: field?.disabled || undefined,
    },
    // The element's own props win the merge: hand it the joined list.
    render:
      ownDescribedBy && isValidElement(render)
        ? cloneElement(render as ReactElement<{ "aria-describedby"?: string }>, {
            "aria-describedby": describedBy,
          })
        : render,
  });
}

function FieldDescription({ className, render, id, ...props }: useRender.ComponentProps<"p">) {
  const field = useContext(FieldContext);
  const descriptionId = id ?? field?.descriptionId;
  const registerDescription = field?.registerDescription;

  useEffect(() => {
    if (!registerDescription || !descriptionId) {
      return;
    }
    return registerDescription(descriptionId);
  }, [registerDescription, descriptionId]);

  const defaultProps = {
    className: cn("text-muted-foreground text-body-m", className),
    "data-slot": "field-description",
    id: descriptionId,
  };

  return useRender({
    defaultTagName: "p",
    props: mergeProps<"p">(defaultProps, props),
    render,
  });
}

type FieldErrorProps = useRender.ComponentProps<"p">;

function isEmpty(children: ReactNode) {
  return children === null || children === undefined || children === false || children === "";
}

/** The field's error; renders nothing while there is none. */
function FieldError({ children, className, render, id, ...props }: FieldErrorProps) {
  const field = useContext(FieldContext);
  const errorId = id ?? field?.errorId;
  const registerError = field?.registerError;
  const shown = !isEmpty(children);

  useEffect(() => {
    if (!shown || !registerError || !errorId) {
      return;
    }
    return registerError(errorId);
  }, [shown, registerError, errorId]);

  const defaultProps = {
    className: cn("text-destructive text-body-m", className),
    "data-slot": "field-error",
    id: errorId,
    children,
  };

  const element = useRender({
    defaultTagName: "p",
    props: mergeProps<"p">(defaultProps, props),
    render,
    enabled: shown,
  });

  return shown ? element : null;
}

export {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
  useFieldControlProps,
  type FieldControlProps,
  type FieldErrorProps,
  type FieldProps,
};
