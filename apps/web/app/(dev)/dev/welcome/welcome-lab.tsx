"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Button, Input, Label } from "@louez/ui";

import { WelcomeOverlay, requestWelcome } from "@/components/dashboard/welcome-overlay";

/**
 * Plays the end of the onboarding on demand, without an account to create:
 * the welcome screen alone, as often as needed, or the real handover from a
 * finished onboarding to the dashboard. A development tool: its words stay
 * unlocalised.
 */
export const WelcomeLab = () => {
  const router = useRouter();
  const [storeName, setStoreName] = useState("Ar Mor Location");
  const [firstName, setFirstName] = useState("Téo");
  // A new key mounts a new overlay, which reads the request again.
  const [run, setRun] = useState(0);

  return (
    <main className="mx-auto max-w-md space-y-xxl px-xxl py-[calc(var(--space-xxl)*2)]">
      <div className="space-y-xs">
        <h1 className="text-body-xl font-heavy">Fin de l'onboarding</h1>
        <p className="text-muted-foreground text-body-m">
          L'écran « … est en ligne » qui ouvre l'espace, seul ou avec le passage réel vers le
          tableau de bord.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-l">
        <div className="space-y-s">
          <Label htmlFor="welcome-store">Boutique</Label>
          <Input
            id="welcome-store"
            value={storeName}
            onChange={(event) => setStoreName(event.target.value)}
          />
        </div>
        <div className="space-y-s">
          <Label htmlFor="welcome-name">Prénom</Label>
          <Input
            id="welcome-name"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-col gap-m">
        <Button
          onClick={() => {
            requestWelcome();
            setRun((current) => current + 1);
          }}
        >
          Jouer l'écran de fin
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            requestWelcome();
            router.push("/dashboard");
          }}
        >
          Simuler la fin de l'onboarding (vers le tableau de bord)
        </Button>
      </div>

      {run > 0 && <WelcomeOverlay key={run} storeName={storeName} firstName={firstName} />}
    </main>
  );
};
