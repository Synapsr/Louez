import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { getAccountDeletionPreview } from "@/lib/account-deletion/account-deletion";
import { accountDeletionRepository } from "@/lib/account-deletion/database-repository";
import { auth } from "@/lib/auth";
import { isStandaloneMode } from "@/lib/deployment";
import { isSelfHosted } from "@/lib/hosting";

import { AccountDeletionGuide } from "./account-deletion-guide";

export const instant = false;

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("legalPages.accountDeletion");
  return { title: t("title"), description: t("intro") };
};

const AccountDeletionPage = async () => {
  const session = await auth();
  const userId = session?.user?.id;
  const email = session?.user?.email;
  const account =
    userId && email
      ? {
          email,
          preview: await getAccountDeletionPreview({
            userId,
            repository: accountDeletionRepository,
          }),
        }
      : null;

  return (
    <AccountDeletionGuide
      account={account}
      verification={isStandaloneMode() ? "password" : "email"}
      transferOwnership={!isSelfHosted()}
    />
  );
};

export default AccountDeletionPage;
