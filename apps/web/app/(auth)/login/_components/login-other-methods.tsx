import type { ReactNode } from "react";

/**
 * The other ways in, under the Google button (« Utiliser une clé d’accès », « Utiliser un mot de
 * passe », « Utiliser un code par e-mail »): short labels that never wrap. Two links sit centred
 * with a hairline between them, at equal gaps; where the row is too narrow for both on one line
 * (a phone), they stack, centred, without the hairline. The passkey link's error takes a line of
 * its own below (order-last basis-full on it).
 */
export const LoginOtherMethods = ({ start, end }: { start: ReactNode; end: ReactNode }) => (
  <div className="@container">
    <div className="flex flex-col flex-wrap items-center justify-center gap-x-l gap-y-m text-body-m @sm:flex-row [&>button]:whitespace-nowrap">
      {start}
      {start && end && <span aria-hidden className="bg-border hidden h-4 w-px @sm:block" />}
      {end}
    </div>
  </div>
);
