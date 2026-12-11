"use client";

import { useState } from "react";

import { Sparkles } from "lucide-react";

import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "@louez/ui";

import { ConnectAgentDialog } from "@/components/agent-connections/connect-agent-dialog";

import { DesignSystemSpecimen } from "./design-system-specimen";

/**
 * The hero header (`layout="hero"`): the sky across the top, the glass key on
 * it, then the words aligned to the start. One generic specimen, with a badge
 * beside the title and the footer's way out at the start, and the real
 * dialog that wears it (the connect guide, fed a sample address).
 */
export const HeroDialogsDemo = () => {
  const [connectOpen, setConnectOpen] = useState(false);
  return (
    <DesignSystemSpecimen label='<DialogHeader sky layout="hero" heroKey={…}>'>
      <Dialog>
        <DialogTrigger render={<Button variant="outline" />}>Héros Prune, avec badge</DialogTrigger>
        <DialogPopup className="sm:max-w-md">
          <DialogHeader sky="prune" layout="hero" heroKey={<Sparkles />}>
            <div className="flex items-center gap-m">
              <DialogTitle>Le conseiller web</DialogTitle>
              <Badge variant="tertiary">Bêta</Badge>
            </div>
            <DialogDescription>
              Il répond à vos clients sur votre boutique, avec vos produits, vos prix et vos
              disponibilités.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter variant="bare">
            <DialogClose render={<Button variant="ghost" />}>Plus tard</DialogClose>
            <DialogClose render={<Button />}>L'essayer</DialogClose>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
      <Button variant="outline" onClick={() => setConnectOpen(true)}>
        Connecter votre assistant IA
      </Button>
      <ConnectAgentDialog
        open={connectOpen}
        onOpenChange={setConnectOpen}
        mcpUrl="https://app.louez.app/api/mcp"
        oauthAvailable
      />
    </DesignSystemSpecimen>
  );
};
