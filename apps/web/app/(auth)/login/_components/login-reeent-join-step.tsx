import { cn } from "@louez/utils";

interface LoginReeentJoinStepProps {
  number: number;
  title: string;
  description: string;
  /** Set on the step the visitor is on: a light tile, labelled « Vous êtes ici » from `lg`. */
  currentLabel?: string;
  className?: string;
}

/** One of the steps to join reeent, as a glass tile over the panel's photo. */
export const LoginReeentJoinStep = ({
  number,
  title,
  description,
  currentLabel,
  className,
}: LoginReeentJoinStepProps) => {
  const isCurrent = currentLabel !== undefined;

  return (
    <li
      aria-current={isCurrent ? "step" : undefined}
      className={cn(
        "flex max-w-[470px] items-center gap-3 rounded-[22px] border py-3 ps-3 pe-3.5 backdrop-blur-[22px] backdrop-saturate-[1.6] lg:w-[470px] lg:max-w-full lg:gap-3.5 lg:py-3.5 lg:ps-3.5 lg:pe-[18px]",
        isCurrent
          ? "text-reeent-ink border-white/90 bg-white/90 shadow-[0_14px_40px_--theme(--color-reeent-ink/30%)]"
          : "bg-reeent-ink/55 border-white/30 bg-linear-to-b from-white/8 to-white/8 text-white shadow-[0_10px_36px_--theme(--color-reeent-ink/28%),inset_0_1px_0_--theme(--color-white/18%)]",
        className,
      )}
    >
      <span
        className={cn(
          "grid size-[34px] flex-none place-items-center rounded-full text-sm font-[650] lg:size-10 lg:text-base",
          isCurrent
            ? "bg-lueur-500 text-reeent-ink"
            : "bg-white/16 text-white ring-1 ring-white/40 ring-inset",
        )}
      >
        {number}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-base leading-[normal] font-[650]">{title}</span>
        <span
          className={cn(
            "text-[13.5px] leading-[1.4]",
            isCurrent ? "text-reeent-text-2" : "text-white/82",
          )}
        >
          {description}
        </span>
      </span>
      {isCurrent ? (
        <span className="bg-reeent-ink hidden flex-none self-start rounded-full px-2.5 py-1 text-xs leading-[normal] font-semibold text-white lg:inline">
          {currentLabel}
        </span>
      ) : null}
    </li>
  );
};
