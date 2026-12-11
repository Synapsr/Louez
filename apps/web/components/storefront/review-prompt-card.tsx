import { ExternalLinkIcon, StarIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

interface ReviewPromptCardProps {
  storeName: string;
  reviewUrl: string;
}

/** After a completed rental: five stars, one line, one link to Google. */
export const ReviewPromptCard = ({ storeName, reviewUrl }: ReviewPromptCardProps) => {
  const t = useTranslations("storefront.account.reviewPrompt");

  return (
    <div className="flex flex-col gap-l corner-xl bg-warning/12 p-xl sm:flex-row sm:items-center sm:gap-xl sm:p-xxl">
      <div aria-hidden className="flex items-center gap-xxs text-warning">
        {Array.from({ length: 5 }).map((_, index) => (
          <StarIcon key={index} className="size-5 fill-current" />
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-body-l font-medium">{t("title")}</p>
        <p className="text-body-m text-muted-foreground">{t("description", { name: storeName })}</p>
      </div>
      <Button
        size="lg"
        className="h-11 w-full sm:w-auto lg:h-9"
        render={<a href={reviewUrl} target="_blank" rel="noopener noreferrer" />}
      >
        {t("leaveReview")}
        <ExternalLinkIcon data-slot="icon" />
      </Button>
    </div>
  );
};
