"use client";

import type { MouseEvent } from "react";

import Link from "next/link";

import { ArrowLeft } from "lucide-react";

import { Button } from "@louez/ui";

import { useNativeApp } from "@/hooks/use-native-app";

interface LegalBackButtonProps {
  /** Where "Back" goes when this tab has no page before (a legal link opened in a new tab). */
  fallbackHref: string;
  label: string;
}

/**
 * Inside the Louez app, back to the page the person came from: the sign-up
 * they were filling in, the onboarding step, the menu. The app opens these
 * pages in place, so the page before is the one to return to. A browser, or a
 * page with none before, follows the link.
 */
export const LegalBackButton = ({ fallbackHref, label }: LegalBackButtonProps) => {
  const { isNativeApp } = useNativeApp();
  const goBack = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isNativeApp || window.history.length <= 1) return;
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
