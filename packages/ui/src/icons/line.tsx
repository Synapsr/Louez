// Nucleo UI Outline 18 (https://nucleoapp.com) — the line icons of the
// dashboard navigation (sidebar rows, phone tab bar, bell, settings nav,
// header). Single-stroke 18px glyphs drawn in `currentColor`, so a row tints
// its icon with plain text utilities (pierre at rest, Outremer when current).
// The Nucleo Glass set (./glass) stays for illustrations only.
//
// License (see /NOTICE): © Nucleo, used under https://nucleoapp.com/license —
// NOT covered by the repository license and requires a valid Nucleo license.
// The most restrictive standard-license project category is capped at 100
// icons, so every icon this app uses must be re-exported from a barrel to
// keep the count auditable. Never copy the SVG sources into the repo; they are
// consumed from Nucleo's official `nucleo-ui-outline-18` npm package.
export {
  IconBellOutline18 as NotificationsLineIcon,
  // The online advisor: the AI answering on the storefront, a chat bubble with its sparkle.
  IconChatBubbleSparkleOutline18 as AdvisorLineIcon,
  IconBox2Outline18 as ProductLineIcon,
  IconCalendarOutline18 as ReservationsLineIcon,
  IconChartColumnOutline18 as AnalyticsLineIcon,
  IconCircleQuestionOutline18 as HelpLineIcon,
  IconCreditCardOutline18 as BillingLineIcon,
  IconGearOutline18 as SettingsLineIcon,
  IconGridOutline18 as MenuLineIcon,
  IconHouse3Outline18 as HomeLineIcon,
  // « Se faire connaître »: a megaphone, the plain reading of the section.
  IconMegaphoneOutline18 as VisibilityLineIcon,
  IconMsgOutline18 as CommunicationLineIcon,
  IconShopOutline18 as StoreLineIcon,
  IconSidebarLeftOutline18 as SidebarLineIcon,
  IconSparkle2Outline18 as WhatsNewLineIcon,
  // The nav's Équipe: a briefcase, so it never mirrors Clients' people.
  IconSuitcaseOutline18 as CollaboratorsLineIcon,
  IconUsersOutline18 as CustomersLineIcon,
  // The voice agent: the waveform of the fill set's VoiceFillIcon, in line.
  IconWaveformLinesOutline18 as VoiceAgentLineIcon,
  // A reservation's status, the glyph of its tile in the list
  // (`ReservationStatusTile`): told by the rental's own moments.
  IconHourglassOutline18 as StatusPendingLineIcon,
  IconFilePenOutline18 as StatusQuoteLineIcon,
  IconCalendarCheckOutline18 as StatusConfirmedLineIcon,
  IconHandHoldingBoxOutline18 as StatusOngoingLineIcon,
  IconBoxCheckOutline18 as StatusCompletedLineIcon,
  IconCalendarXmarkOutline18 as StatusCancelledLineIcon,
  IconCircleXmarkOutline18 as StatusRejectedLineIcon,
  IconFileXmarkOutline18 as StatusDeclinedLineIcon,
  // « À vérifier »: each kind of item, by what it is about.
  IconGavelOutline18 as DisputeLineIcon,
  IconMoneyRefundOutline18 as RefundLineIcon,
  IconReceiptOutline18 as CreditNoteLineIcon,
  IconShieldCheckOutline18 as DepositLineIcon,
  IconInvoiceOutline18 as InvoiceLineIcon,
  IconEnvelopeAlertOutline18 as MessageNotSentLineIcon,
  IconUserPlusOutline18 as InvitationLineIcon,
  IconHandshakeOutline18 as PartnerLineIcon,
  type IconProps as LineIconProps,
} from "nucleo-ui-outline-18";
