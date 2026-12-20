"use client";

import type { MouseEvent } from "react";

import Link from "next/link";

import { ArrowLeft } from "lucide-react";

import { Button } from "@louez/ui";

interface LegalBackButtonProps {
  /** Where "Back" goes when this tab has no page before (a legal link opened in a new tab). */
  fallbackHref: string;
  label: string;
}

/**
 * Back to the page the visitor came from: the sign-up they were filling in,
 * the onboarding step, the menu. The Louez app opens these pages in place, so
 * the page before is the one to return to. A page opened in its own tab has
 * none and follows its link.
 */
export const LegalBackButton = ({ fallbackHref, label }: LegalBackButtonProps) => {
  const goBack = (event: MouseEvent<HTMLAnchorElement>) => {
    if (window.history.length <= 1) return;
    event.preventDefault();
    window.history.back();
  };

  return (
    <Button variant="ghost" render={<Link href={fallbackHref} onClick={goBack} />}>
      <ArrowLeft className="mr-m h-4 w-4" />
      {label}
    </Button>
  );
};
