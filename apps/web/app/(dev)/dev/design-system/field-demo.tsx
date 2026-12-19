"use client";

import { useState } from "react";

import {
  Input,
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@louez/ui";
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
  useFieldControlProps,
} from "@louez/ui/components/field";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const PICKUP_OPTIONS = [
  { value: "store", label: "Retrait en boutique" },
  { value: "delivery", label: "Livraison" },
] as const;

/** A Select trigger wired by hand: Base UI's trigger is not an input FieldControl can render. */
const FieldSelectTrigger = () => {
  const controlProps = useFieldControlProps();

  return (
    <SelectTrigger touch {...controlProps}>
      <SelectValue />
    </SelectTrigger>
  );
};

export const FieldDemo = () => {
  const [email, setEmail] = useState("maelle.legall@");
  const isEmailInvalid = !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);

  return (
    <DesignSystemGroup
      id="composants-field"
      title="Field, FieldLabel, FieldControl, FieldDescription, FieldError"
      note="Un champ et ses textes reliés pour les technologies d'assistance : htmlFor, aria-describedby (aide puis erreur, seulement celles affichées), aria-invalid. Le formulaire décide de l'invalidité ; Field ne valide rien. Label suit l'échelle (text-body-l, puis text-body-m dès sm)."
    >
      <DesignSystemSpecimen
        label="Aide, erreur (corrigez l'adresse pour la faire disparaître), désactivé"
        className="grid items-start sm:grid-cols-2 xl:grid-cols-3"
      >
        <Field>
          <FieldLabel>Nom du produit</FieldLabel>
          <FieldControl render={<Input defaultValue="Kayak biplace" />} />
          <FieldDescription>Le nom que voit le client sur la boutique.</FieldDescription>
        </Field>
        <Field invalid={isEmailInvalid}>
          <FieldLabel>E-mail du client</FieldLabel>
          <FieldControl
            render={
              <Input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.currentTarget.value)}
              />
            }
          />
          <FieldDescription>Le contrat et la facture partent à cette adresse.</FieldDescription>
          <FieldError>{isEmailInvalid ? "Saisissez une adresse e-mail valide." : null}</FieldError>
        </Field>
        <Field disabled>
          <FieldLabel>Référence</FieldLabel>
          <FieldControl render={<Input defaultValue="R-2412" />} />
          <FieldDescription>Attribuée à la création, non modifiable.</FieldDescription>
        </Field>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="Textarea dans un Field ; Select relié à la main (useFieldControlProps) ; touch sur Input et SelectTrigger (44 px au doigt)"
        className="grid items-start sm:grid-cols-2 xl:grid-cols-3"
      >
        <Field invalid>
          <FieldLabel>Note interne</FieldLabel>
          <FieldControl render={<Textarea defaultValue="Trop court" />} />
          <FieldError>Au moins 20 caractères.</FieldError>
        </Field>
        <Field>
          <FieldLabel>Mode de retrait</FieldLabel>
          <Select items={PICKUP_OPTIONS} defaultValue="store">
            <FieldSelectTrigger />
            <SelectPopup>
              {PICKUP_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <FieldDescription>SelectTrigger touch.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel>Ville</FieldLabel>
          <FieldControl render={<Input touch defaultValue="Portsall" />} />
          <FieldDescription>Input touch.</FieldDescription>
        </Field>
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
