/** reeent's focus ring: a Lueur outline, off the control. */
const REEENT_FOCUS =
  "focus-visible:ring-0 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lueur-600";

/** reeent's light pill (Google): 50 px on a phone, 52 px from `lg`. */
const REEENT_LIGHT_BUTTON = `border-reeent-line-strong hover:bg-reeent-well hover:text-reeent-ink focus-visible:border-reeent-line-strong h-[50px] min-h-0 w-full gap-2.5 rounded-full px-[22px] py-0 text-[15.5px] font-[550] tracking-[-0.005em] lg:h-[52px] lg:px-[26px] lg:text-base ${REEENT_FOCUS}`;

/**
 * The entry step's classes. Loueurs sent by reeent see it in reeent's look (Urbanist,
 * pill buttons, an ink action), at reeent's phone sizes below `lg` and its desktop
 * sizes from it; every other visitor sees Louez's.
 */
export const EMAIL_STEP_CLASS_NAMES = {
  default: {
    root: "space-y-xxl",
    header: "space-y-m text-center",
    title: "text-body-xxl font-heavy",
    description: "text-muted-foreground mx-auto max-w-sm text-body-m",
    controls: "space-y-xxl",
    googleButton: undefined,
    form: "space-y-m",
    input: "*:h-11.5",
    // The back office's XL button is 44 px: here it takes the 48 px of the field and the
    // Google button beside it.
    submit: "w-full in-[.theme-lagon]:h-12",
    otherMethodButton: undefined,
  },
  reeent: {
    root: "font-urbanist text-reeent-ink flex flex-col gap-[18px] leading-[normal] font-[520] lg:gap-[22px]",
    header: "flex flex-col gap-[18px] lg:gap-[22px]",
    title: "text-[30px] leading-[1.12] font-semibold tracking-[-0.03em] lg:text-[44px]",
    description: "text-reeent-text-2 text-[16.5px] leading-[1.55]",
    controls: "mt-1.5 flex flex-col gap-[18px] lg:gap-[22px]",
    googleButton: REEENT_LIGHT_BUTTON,
    // The labels keep reeent's line height (18 px, 16 px from `sm`) and tracking, not the Label's
    // Graphical type scale.
    form: "flex flex-col gap-[18px] lg:gap-[22px] [&>div]:gap-1.5 **:data-[slot=label]:text-reeent-text-2 **:data-[slot=label]:text-[13px] **:data-[slot=label]:font-[550] **:data-[slot=label]:leading-4.5 **:data-[slot=label]:tracking-normal sm:**:data-[slot=label]:leading-4",
    input:
      "border-reeent-line-strong ring-lueur-100 has-focus-visible:border-lueur-600 rounded-[14px] text-[15px] before:rounded-[13px] *:h-[46px] *:px-[14px] sm:text-[15px]",
    // shadow-none: the default Button's inner sheen is Louez's, reeent's ink button is flat.
    submit: `bg-reeent-ink hover:bg-reeent-ink/90 focus-visible:border-transparent h-[50px] w-full gap-2 rounded-full px-[22px] text-[15.5px] font-[550] tracking-[-0.005em] text-white shadow-none lg:h-[52px] lg:px-[26px] lg:text-base ${REEENT_FOCUS}`,
    // leading-[normal]: the links row sets Louez's line height, reeent's links keep the font's.
    otherMethodButton: `text-reeent-ink-2 hover:text-reeent-ink rounded-sm text-[14.5px] leading-[normal] font-medium underline underline-offset-[3px] outline-none ${REEENT_FOCUS}`,
  },
} as const;
