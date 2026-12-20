"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Alert, AlertAction, AlertDescription, AlertTitle, Button } from "@louez/ui";
import { InfoCircleIcon, TriangleAlertIcon } from "@louez/ui/icons";
import { rejectReturnDateChange } from "@/app/(dashboard)/dashboard/reservations/date-change-actions";
import type { DateChangeRequest } from "@louez/validations";

interface DateChangeReviewProps {
  reservationId: string;
  request: DateChangeRequest;
  dateLabel: string;
  canWrite: boolean;
  onApply?: () => void;
}

export const DateChangeReview = ({
  reservationId,
  request,
  dateLabel,
  canWrite,
  onApply,
}: DateChangeReviewProps) => {
  const t = useTranslations("storefront.account.dateChange");
  const router = useRouter();
  const reject = useMutation({
    mutationFn: async () => {
      const result = await rejectReturnDateChange(reservationId, request.id);
      if ("error" in result) throw new Error("rejected");
    },
    onSuccess: () => router.refresh(),
  });
  return (
    <div className="mb-xxl flex flex-col gap-l">
      <Alert role="status" variant="info">
        <InfoCircleIcon />
        <AlertTitle role="heading" aria-level={2}>
          {t("reviewTitle")}
        </AlertTitle>
        <AlertDescription>
          <p className="font-medium">
            {t("newEnd")}: {dateLabel}
          </p>
          {request.reason ? <p className="whitespace-pre-wrap">{request.reason}</p> : null}
          <p>{t("reviewHelp")}</p>
        </AlertDescription>
        {canWrite ? (
          <AlertAction className="flex-wrap gap-m">
            {onApply ? (
              <Button type="button" onClick={onApply}>
                {t("apply")}
              </Button>
            ) : (
              <Button render={<Link href={`/dashboard/reservations/${reservationId}/edit`} />}>
                {t("review")}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={reject.isPending}
              onClick={() => reject.mutate()}
            >
              {t("reject")}
            </Button>
          </AlertAction>
        ) : null}
      </Alert>
      {reject.isError ? (
        <Alert variant="error">
          <TriangleAlertIcon />
          <AlertDescription>{t("reviewError")}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
};
