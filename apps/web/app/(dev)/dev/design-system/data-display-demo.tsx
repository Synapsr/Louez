"use client";

import { useState } from "react";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  AnimatedIconSwap,
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  Logo,
  LogoIcon,
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
  ScrollArea,
  Separator,
  Skeleton,
  Spinner,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@louez/ui";

import { STATUS_CONFIG } from "@/app/(dashboard)/dashboard/reservations/reservations-utils";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";
import {
  FIXTURE_CUSTOMERS,
  FIXTURE_PRODUCTS,
  FIXTURE_RESERVATIONS,
} from "./design-system.fixtures";

export const DataDisplayDemo = () => {
  const t = useTranslations("dashboard.reservations");
  const [copied, setCopied] = useState(false);
  // Base UI formats the value in the runtime locale unless told: the server
  // (Node, en-US) and a French browser would print "72%" and "72 %".
  const { intl: formatLocale } = useFormatLocale();

  return (
    <DesignSystemGroup
      title="Table, Avatar, Progress, Skeleton, Spinner, Separator, ScrollArea, Logo, AnimatedIconSwap"
      note="Les briques des listes et des fiches."
    >
      <div className="bg-card shadow-card overflow-hidden corner-l">
        <Table>
          <TableCaption>Réservations de la semaine</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>N°</TableHead>
              <TableHead>Client</TableHead>
              <TableHead>Produit</TableHead>
              <TableHead>Période</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead className="text-right">Montant</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {FIXTURE_RESERVATIONS.map((reservation) => (
              <TableRow key={reservation.id}>
                <TableCell className="font-data">{reservation.number}</TableCell>
                <TableCell className="font-medium">{reservation.customer}</TableCell>
                <TableCell>{reservation.product}</TableCell>
                <TableCell className="text-muted-foreground">{reservation.period}</TableCell>
                <TableCell>
                  <Badge variant={STATUS_CONFIG[reservation.status].badgeVariant}>
                    {t(`status.${reservation.status}`)}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {reservation.amount}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={5}>Total</TableCell>
              <TableCell className="text-right font-medium tabular-nums">440,00 €</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>

      <DesignSystemSpecimen label="Avatar : photo, initiales, tailles">
        <Avatar className="size-10">
          <AvatarImage src="/images/founders/teo.webp" alt="Téo" />
          <AvatarFallback>TG</AvatarFallback>
        </Avatar>
        {FIXTURE_CUSTOMERS.map((customer, index) => (
          <Avatar key={customer.id} className={index % 2 === 0 ? "size-8" : "size-12"}>
            <AvatarFallback>{customer.initials}</AvatarFallback>
          </Avatar>
        ))}
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="Progress : simple, avec libellé et valeur"
        className="grid sm:grid-cols-2"
      >
        <Progress value={35} locale={formatLocale} aria-label="Acompte réglé" />
        <Progress value={72} locale={formatLocale}>
          <div className="flex items-center justify-between gap-m text-body-s">
            <ProgressLabel>Caution autorisée</ProgressLabel>
            <ProgressValue />
          </div>
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen label="Skeleton, Spinner, Separator">
        <div className="flex w-64 items-center gap-l">
          <Skeleton className="size-10 corner-full" />
          <div className="flex-1 space-y-s">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
        <Spinner />
        <Spinner className="size-6" />
        <div className="flex h-8 items-center gap-l text-body-m">
          <span>Vélos</span>
          <Separator orientation="vertical" />
          <span>Nautique</span>
          <Separator orientation="vertical" />
          <span>Équipement</span>
        </div>
        <Separator className="w-full" />
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label='ScrollArea orientation="vertical", "horizontal", "both"'
        className="grid grid-cols-[minmax(0,1fr)] items-start md:grid-cols-3"
      >
        <ScrollArea orientation="vertical" className="h-40">
          <ul className="space-y-m pe-l">
            {[...FIXTURE_PRODUCTS, ...FIXTURE_PRODUCTS].map((product, index) => (
              <li
                key={`${product.id}-${index < FIXTURE_PRODUCTS.length ? "a" : "b"}`}
                className="bg-muted flex justify-between corner-m px-l py-m text-body-m"
              >
                <span>{product.name}</span>
                <span className="text-muted-foreground font-data">{product.stock} en stock</span>
              </li>
            ))}
          </ul>
        </ScrollArea>
        <ScrollArea orientation="horizontal">
          <ul className="flex gap-m pb-l">
            {FIXTURE_PRODUCTS.map((product) => (
              <li
                key={product.id}
                className="bg-muted w-40 shrink-0 corner-m px-l py-m text-body-m"
              >
                <span className="block truncate">{product.name}</span>
                <span className="text-muted-foreground font-data text-body-s">
                  {product.dailyPrice} / jour
                </span>
              </li>
            ))}
          </ul>
        </ScrollArea>
        <ScrollArea orientation="both" className="h-40">
          <div className="grid w-[36rem] grid-cols-4 gap-m pe-l pb-l">
            {[...FIXTURE_PRODUCTS, ...FIXTURE_PRODUCTS].flatMap((product, index) =>
              ["lun", "mar", "mer", "jeu"].map((day) => (
                <span
                  key={`${product.id}-${index < FIXTURE_PRODUCTS.length ? "a" : "b"}-${day}`}
                  className="bg-muted truncate corner-s px-m py-s text-body-s"
                >
                  {day} · {product.name}
                </span>
              )),
            )}
          </div>
        </ScrollArea>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen label="Logo, LogoIcon, AnimatedIconSwap">
        <Logo />
        <LogoIcon size={32} />
        <Button variant="outline" onClick={() => setCopied((current) => !current)}>
          <AnimatedIconSwap activeKey={copied ? "done" : "copy"} data-icon="start">
            {copied ? <Check /> : <Copy />}
          </AnimatedIconSwap>
          {copied ? "Lien copié" : "Copier le lien"}
        </Button>
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
