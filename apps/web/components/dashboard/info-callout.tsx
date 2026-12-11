import type { ReactNode } from "react";

import { Alert, AlertDescription } from "@louez/ui";
import { InfoCircleIcon } from "@louez/ui/icons";

type InfoCalloutProps = {
  children: ReactNode;
  className?: string;
};

/** A note beside a form: it informs, it is not news, so it waits its turn (`status`). */
export const InfoCallout = ({ children, className }: InfoCalloutProps) => (
  <Alert variant="info" role="status" className={className}>
    <InfoCircleIcon />
    <AlertDescription>{children}</AlertDescription>
  </Alert>
);
