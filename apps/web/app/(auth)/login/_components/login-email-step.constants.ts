/** reeent's focus ring: a Lueur outline, off the control. */
const REEENT_FOCUS =
  "focus-visible:ring-0 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lueur-600";

/** reeent's light pill (passkey, Google): 50 px on a phone, 52 px from `lg`. */
const REEENT_LIGHT_BUTTON = `border-reeent-line-strong hover:bg-reeent-well hover:text-reeent-ink focus-visible:border-reeent-line-strong h-[50px] min-h-0 w-full gap-2.5 rounded-full px-[22px] py-0 text-[15.5px] font-[550] tracking-[-0.005em] lg:h-[52px] lg:px-[26px] lg:text-base ${REEENT_FOCUS}`;

/**
 * The entry step's classes. Loueurs sent by reeent see it in reeent's look (Urbanist,
 * pill buttons, an ink action), at reeent's phone sizes below `lg` and its desktop
 * sizes from it; every other visitor sees Louez's.
 */
export const EMAIL_STEP_CLASS_NAMES = {
  default: {
    root: "space-y-6",
    header: "space-y-2 text-center",
    title: "text-2xl font-semibold",
    description: "text-muted-foreground mx-auto max-w-sm text-sm",
    controls: "space-y-6",
    passkeyButton: undefined,
    googleButton: "h-12 w-full text-base font-medium",
    form: "space-y-2",
    input: "*:h-12",
    submit: "w-full",
    otherMethod: "text-center text-sm",
    otherMethodButton: "text-muted-foreground hover:text-primary underline underline-offset-4",
  },
  reeent: {
    root: "font-urbanist text-reeent-ink flex flex-col gap-[18px] leading-[normal] font-[520] lg:gap-[22px]",
    header: "flex flex-col gap-[18px] lg:gap-[22px]",
    title: "text-[30px] leading-[1.12] font-semibold tracking-[-0.03em] lg:text-[44px]",
    description: "text-reeent-text-2 text-[16.5px] leading-[1.55]",
    controls: "mt-1.5 flex flex-col gap-[18px] lg:gap-[22px]",
    passkeyButton: REEENT_LIGHT_BUTTON,
    googleButton: REEENT_LIGHT_BUTTON,
    form: "flex flex-col gap-[18px] lg:gap-[22px] [&>div]:gap-1.5 **:data-[slot=label]:text-reeent-text-2 **:data-[slot=label]:text-[13px] **:data-[slot=label]:font-[550]",
    input:
      "border-reeent-line-strong ring-lueur-100 has-focus-visible:border-lueur-600 rounded-[14px] text-[15px] before:rounded-[13px] *:h-[46px] *:px-[14px] sm:text-[15px]",
    submit: `bg-reeent-ink hover:bg-reeent-ink/90 focus-visible:border-transparent h-[50px] w-full gap-2 rounded-full px-[22px] text-[15.5px] font-[550] tracking-[-0.005em] text-white lg:h-[52px] lg:px-[26px] lg:text-base ${REEENT_FOCUS}`,
    otherMethod: "text-center",
    otherMethodButton: `text-reeent-ink-2 hover:text-reeent-ink rounded-sm text-[14.5px] font-medium underline underline-offset-[3px] outline-none ${REEENT_FOCUS}`,
  },
} as const;
