"use client";

import { useEffect, useRef } from "react";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { FieldError } from "@louez/ui/components/field";

import type { CustomerEmailOwner } from "./customer-form.types";

interface CustomerFormEmailOwnerProps {
  id: string;
  owner: CustomerEmailOwner;
  /** Editing a record: its owner opens aside, so the Sheet's changes stay. */
  openAside: boolean;
}

/** Under the e-mail field: the server refused it, here is whose record already has it. */
export const CustomerFormEmailOwner = ({ id, owner, openAside }: CustomerFormEmailOwnerProps) => {
  const t = useTranslations("dashboard.customers.fields");
  const ref = useRef<HTMLParagraphElement>(null);

  // Told after the submit, maybe out of view (a phone, a long form): bring it in.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [owner]);

  return (
    <FieldError render={<p ref={ref} />} id={id} role="alert">
      {t("duplicate", { name: owner.name })}{" "}
      <Link
        href={`/dashboard/customers/${owner.id}`}
        target={openAside ? "_blank" : undefined}
        className="font-medium underline underline-offset-2"
      >
        {t("viewCustomer")}
      </Link>
    </FieldError>
  );
};
