import { ArrowDown, ArrowUp, CornerDownLeft } from "lucide-react";

import { Button } from "@louez/ui";
import { CodeBlock } from "@louez/ui/components/code-block";
import { CopyField } from "@louez/ui/components/copy-field";
import { Kbd, KbdGroup } from "@louez/ui/components/kbd";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const EMBED_CODE = `<script src="https://louez.io/embed.js" data-store="ar-mor-location" async></script>`;

export const ClipboardDemo = () => (
  <DesignSystemGroup
    id="composants-presse-papiers"
    title="CopyField, CodeBlock, Kbd"
    note="Une valeur à copier (adresse, clé, lien) avec son bouton en fin de champ ; un extrait de code sur un puits, défilant ou replié (wrap), bouton de copie optionnel ; les touches de clavier (key) et le raccourci discret dans un bouton (inline). Tous sur useCopyToClipboard."
  >
    <DesignSystemSpecimen label="CopyField" className="grid items-start sm:grid-cols-2">
      <CopyField
        value="https://ar-mor-location.louez.io"
        copyLabel="Copier le lien de la boutique"
        copiedLabel="Lien copié"
        aria-label="Lien de la boutique"
      />
      <CopyField
        value="https://mcp.louez.io/v1"
        copyLabel="Copier l'adresse du serveur"
        copiedLabel="Adresse copiée"
        aria-label="Adresse du serveur MCP"
      />
    </DesignSystemSpecimen>

    <DesignSystemSpecimen
      label="CodeBlock : défilant avec copie ; wrap sans copie"
      className="grid gap-l"
    >
      <CodeBlock code={EMBED_CODE} copyLabel="Copier le code" copiedLabel="Code copié" />
      <CodeBlock code={EMBED_CODE} wrap />
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label='Kbd variant="key" (default, size="icon"), KbdGroup ; variant="inline" dans un bouton'>
      <KbdGroup>
        <Kbd>⌘</Kbd>
        <Kbd>K</Kbd>
      </KbdGroup>
      <KbdGroup>
        <Kbd size="icon">
          <ArrowUp aria-hidden />
          <span className="sr-only">Flèche haut</span>
        </Kbd>
        <Kbd size="icon">
          <ArrowDown aria-hidden />
          <span className="sr-only">Flèche bas</span>
        </Kbd>
        <span className="text-muted-foreground text-body-s">pour naviguer</span>
      </KbdGroup>
      <KbdGroup>
        <Kbd size="icon">
          <CornerDownLeft aria-hidden />
          <span className="sr-only">Entrée</span>
        </Kbd>
        <span className="text-muted-foreground text-body-s">pour ouvrir</span>
      </KbdGroup>
      <Button>
        Enregistrer
        <Kbd variant="inline">⌘S</Kbd>
      </Button>
      <Button variant="outline">
        Rechercher
        <Kbd variant="inline">/</Kbd>
      </Button>
    </DesignSystemSpecimen>
  </DesignSystemGroup>
);
