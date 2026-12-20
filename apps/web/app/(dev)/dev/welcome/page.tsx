import type { Metadata } from "next";

import { WelcomeLab } from "./welcome-lab";

export const metadata: Metadata = {
  title: "Fin de l'onboarding · Dev",
  robots: { index: false, follow: false },
};

/** A bench for the screen that closes the onboarding (development only, see the layout). */
export default function WelcomeDevPage() {
  return <WelcomeLab />;
}
