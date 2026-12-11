import { Mail, Paperclip, Search, SendHorizontal, Sparkles } from "lucide-react";

import {
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
  Label,
  Textarea,
} from "@louez/ui";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const FIELD_SIZES = ["sm", "default", "lg"] as const;

export const TextFieldsDemo = () => (
  <DesignSystemGroup
    title="Label, Input, Textarea, InputGroup, InputOTP"
    note="Trois tailles ; états désactivé, en lecture seule et invalide (aria-invalid). Le focus montre l'anneau --ring."
  >
    <DesignSystemSpecimen label="Input : sm, default, lg" className="grid items-end sm:grid-cols-3">
      {FIELD_SIZES.map((size) => (
        <div key={size} className="flex flex-col gap-m">
          <Label htmlFor={`ds-input-${size}`}>Nom du produit</Label>
          <Input id={`ds-input-${size}`} size={size} placeholder="Vélo électrique Moustache" />
        </div>
      ))}
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label="États" className="grid items-start sm:grid-cols-2 xl:grid-cols-4">
      <div className="flex flex-col gap-m">
        <Label htmlFor="ds-input-filled" helper="Le nom que voit le client sur la boutique.">
          Avec aide
        </Label>
        <Input id="ds-input-filled" defaultValue="Kayak biplace" />
      </div>
      <div className="flex flex-col gap-m">
        <Label htmlFor="ds-input-disabled">Désactivé</Label>
        <Input id="ds-input-disabled" disabled defaultValue="Combinaison néoprène 4/3" />
      </div>
      <div className="flex flex-col gap-m">
        <Label htmlFor="ds-input-readonly">Lecture seule</Label>
        <Input id="ds-input-readonly" readOnly defaultValue="R-2412" />
      </div>
      <div className="flex flex-col gap-m">
        <Label htmlFor="ds-input-invalid">Invalide</Label>
        <Input
          id="ds-input-invalid"
          aria-invalid
          aria-describedby="ds-input-invalid-error"
          defaultValue="maelle.legall@"
        />
        <p id="ds-input-invalid-error" className="text-destructive text-body-s">
          Saisissez une adresse e-mail valide.
        </p>
      </div>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen
      label="Textarea : sm, default, lg, invalide"
      className="grid items-start sm:grid-cols-2 xl:grid-cols-4"
    >
      {FIELD_SIZES.map((size) => (
        <Textarea
          key={size}
          size={size}
          aria-label={`Note interne (${size})`}
          placeholder="Note interne visible par l'équipe"
        />
      ))}
      <Textarea aria-label="Note invalide" aria-invalid defaultValue="Trop court" />
    </DesignSystemSpecimen>

    <DesignSystemSpecimen
      label="InputGroup : adornements, bouton, suffixe"
      className="grid items-start sm:grid-cols-3"
    >
      {/* The group zeroes the control's inline padding: the gap comes from the group. */}
      <InputGroup className="gap-m">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput aria-label="Rechercher" placeholder="Rechercher un client" />
      </InputGroup>
      <InputGroup className="gap-m">
        <InputGroupAddon>
          <Mail />
        </InputGroupAddon>
        <InputGroupInput
          aria-label="E-mail"
          type="email"
          placeholder="contact@ar-mor-location.fr"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton>Vérifier</InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <InputGroup>
        <InputGroupInput aria-label="Caution" inputMode="decimal" defaultValue="300" />
        <InputGroupAddon align="inline-end">
          <InputGroupText>€</InputGroupText>
        </InputGroupAddon>
      </InputGroup>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen
      label="InputGroup : InputGroupTextarea, addons block-start et block-end, InputGroupButton xs, sm, icon-xs, icon-sm"
      className="grid items-start md:grid-cols-2"
    >
      <InputGroup>
        <InputGroupAddon align="block-start">
          <InputGroupText>Message au client</InputGroupText>
        </InputGroupAddon>
        <InputGroupTextarea
          aria-label="Message au client"
          placeholder="Votre vélo vous attend samedi à 9 h."
        />
        <InputGroupAddon align="block-end">
          <InputGroupButton size="icon-xs" aria-label="Joindre un fichier (icon-xs)">
            <Paperclip />
          </InputGroupButton>
          <InputGroupButton size="icon-sm" aria-label="Rédiger avec l'assistant (icon-sm)">
            <Sparkles />
          </InputGroupButton>
          <InputGroupText className="ms-auto">0 / 500</InputGroupText>
          <InputGroupButton size="sm" variant="default">
            Envoyer (sm)
            <SendHorizontal />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      <InputGroup>
        <InputGroupInput aria-label="Code promo" placeholder="ETE2026" />
        <InputGroupAddon align="block-end">
          <InputGroupText>Appliqué au total, hors caution.</InputGroupText>
          <InputGroupButton className="ms-auto">Appliquer (xs)</InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label="InputOTP : code de connexion">
      <InputOTP maxLength={6} aria-label="Code reçu par e-mail">
        <InputOTPGroup>
          <InputOTPSlot index={0} />
          <InputOTPSlot index={1} />
          <InputOTPSlot index={2} />
        </InputOTPGroup>
        <InputOTPSeparator />
        <InputOTPGroup>
          <InputOTPSlot index={3} />
          <InputOTPSlot index={4} />
          <InputOTPSlot index={5} />
        </InputOTPGroup>
      </InputOTP>
      <InputOTP maxLength={4} disabled aria-label="Code désactivé">
        <InputOTPGroup>
          <InputOTPSlot index={0} />
          <InputOTPSlot index={1} />
          <InputOTPSlot index={2} />
          <InputOTPSlot index={3} />
        </InputOTPGroup>
      </InputOTP>
    </DesignSystemSpecimen>
  </DesignSystemGroup>
);
