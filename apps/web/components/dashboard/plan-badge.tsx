import Link from "next/link";

import { Badge } from "@louez/ui";
import { AccentSparklesIcon } from "@louez/ui/icons";

import { UltraMark } from "@/components/dashboard/ultra/ultra-mark";

/** The store's paid plan, leading to the plan's page; nothing on pay-as-you-go. */
export const PlanBadge = ({ planSlug, className }: { planSlug?: string; className?: string }) => {
  const plan = planSlug || "pay_as_you_go";

  // The top plan wears its own mark (components/dashboard/ultra), as on the plan page.
  if (plan === "ultra") {
    return (
      <Link href="/dashboard/settings/subscription" className={className}>
        <UltraMark />
      </Link>
    );
  }

  // Pro is the stone pill.
  const planConfig: Record<
    string,
    { label: string; icon: React.ReactNode; variant: "secondary" | "promo" }
  > = {
    pro: {
      label: "Pro",
      icon: <AccentSparklesIcon />,
      variant: "secondary",
    },
  };

  // Pay-as-you-go (the default) shows no plan badge next to the logo — only the
  // paid tiers get a badge.
  const config = planConfig[plan];
  if (!config) return null;

  return (
    <Badge
      variant={config.variant}
      render={<Link href="/dashboard/settings/subscription" />}
      className={className}
    >
      {config.icon}
      {config.label}
    </Badge>
  );
};
