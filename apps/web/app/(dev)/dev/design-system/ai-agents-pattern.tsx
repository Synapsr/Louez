import {
  AiMascot,
  type AiMascotRole,
  type AiMascotState,
} from "@/components/dashboard/ai-mascot/ai-mascot";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const ROLES = [
  { role: "assistant", label: "Assistant (l'orbe)" },
  { role: "advisor", label: "Conseiller web" },
  { role: "voice", label: "Agent vocal" },
  { role: "none", label: "Sans rôle (none) : l'orbe, comme l'assistant" },
] as const satisfies readonly { role: AiMascotRole; label: string }[];

const STATES = [
  "idle",
  "listen",
  "think",
  "speak",
  "happy",
  "tired",
  "oops",
  "sleep",
  "empty",
] as const satisfies readonly AiMascotState[];

export const AiAgentsPattern = () => (
  <DesignSystemGroup
    id="motifs-ia"
    title="Visages de l'IA"
    note="AiMascot : l'orbe « Minuit » pour l'assistant, la tuile d'icône pour les agents que voient les clients. Chaque état."
  >
    {ROLES.map(({ role, label }) => (
      <DesignSystemSpecimen key={role} label={label} className="gap-xl">
        {STATES.map((state) => (
          <figure key={state} className="flex flex-col items-center gap-s">
            <AiMascot role={role} state={state} size={40} label={`${label}, ${state}`} />
            <figcaption className="text-muted-foreground font-data text-body-xs">
              {state}
            </figcaption>
          </figure>
        ))}
      </DesignSystemSpecimen>
    ))}
  </DesignSystemGroup>
);
