import { getTranslations } from "next-intl/server";

import { Badge } from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";

import type { SuperPdpEnrollment } from "./queries";
import type { PdpVerificationStatus } from "./util.pdp-transmission";

type PdpConnectionDetailsProps = {
  directoryEntryStatus: SuperPdpEnrollment["directoryEntryStatus"];
  environment: SuperPdpEnrollment["environment"];
  verificationStatus: PdpVerificationStatus;
};

const verificationVariants = {
  failed: "error",
  pending: "pending",
  verified: "success",
} as const;

const directoryVariants = {
  created: "success",
  error: "error",
  pending: "pending",
} as const;

const environmentVariants = {
  production: "tertiary",
  sandbox: "warning",
} as const;

/** Read-only state of a live Super PDP connection: KYB, directory, environment. */
export const PdpConnectionDetails = async ({
  directoryEntryStatus,
  environment,
  verificationStatus,
}: PdpConnectionDetailsProps) => {
  const t = await getTranslations("dashboard.settings.invoicing.transmission");

  return (
    <DescriptionList layout="grid" className="gap-xl sm:grid-cols-3">
      <DescriptionItem className="gap-s">
        <DescriptionTerm className="text-body-s font-medium uppercase">
          {t("details.verification")}
        </DescriptionTerm>
        <DescriptionDetails>
          <Badge variant={verificationVariants[verificationStatus]}>
            {t(`verificationStatus.${verificationStatus}`)}
          </Badge>
        </DescriptionDetails>
      </DescriptionItem>

      <DescriptionItem className="gap-s">
        <DescriptionTerm className="text-body-s font-medium uppercase">
          {t("details.directory")}
        </DescriptionTerm>
        <DescriptionDetails>
          {directoryEntryStatus ? (
            <Badge variant={directoryVariants[directoryEntryStatus]}>
              {t(`directoryStatus.${directoryEntryStatus}`)}
            </Badge>
          ) : (
            <Badge variant="tertiary">{t("directoryStatus.missing")}</Badge>
          )}
        </DescriptionDetails>
      </DescriptionItem>

      <DescriptionItem className="gap-s">
        <DescriptionTerm className="text-body-s font-medium uppercase">
          {t("details.environment")}
        </DescriptionTerm>
        <DescriptionDetails>
          <Badge variant={environmentVariants[environment]}>
            {t(`environments.${environment}`)}
          </Badge>
        </DescriptionDetails>
      </DescriptionItem>
    </DescriptionList>
  );
};
