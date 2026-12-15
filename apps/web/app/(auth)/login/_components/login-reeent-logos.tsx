import { LouezLogoLockup } from "@/components/shared/louez-logo-lockup";
import { ReeentLogo } from "@/components/shared/reeent-logo";

/**
 * « reeent × Louez » in the title of the sign-in opened from reeent: both logos at the
 * same x-height (16 px on a phone, 26 px from `lg`), on the title's baseline, on a line
 * of their own.
 */
export const LoginReeentLogos = () => (
  <span className="mt-2.5 block whitespace-nowrap lg:mt-2">
    <ReeentLogo className="inline-block h-[21px] w-[92px] align-[-1px] lg:h-[33.8px] lg:w-[148.4px] lg:align-[-1.56px]" />
    <span aria-hidden="true" className="text-reeent-text-2 mx-2.5 font-medium lg:mx-3.5">
      ×
    </span>
    <LouezLogoLockup className="inline-block h-[21.8px] w-[111.6px] align-[-0.4px] lg:h-[35.2px] lg:w-[180px] lg:align-[-0.58px]" />
  </span>
);
