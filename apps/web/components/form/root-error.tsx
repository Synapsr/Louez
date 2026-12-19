"use client";

import { Alert, AlertDescription } from "@louez/ui";
import { TriangleAlertIcon } from "@louez/ui/icons";

export function RootError({ error }: { error: string | null }) {
  if (!error) return null;

  return (
    <Alert variant="error">
      <TriangleAlertIcon />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  );
}
