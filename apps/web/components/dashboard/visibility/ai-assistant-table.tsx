"use client";

import { useTranslations } from "next-intl";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@louez/ui";

import { AI_ASSISTANT_NAMES, type AiAssistantRow } from "./util.ai-assistant-rows";

/** Visits, reservations when known, and crawler reads per assistant, the most active first. */
export const AiAssistantTable = ({ rows }: { rows: readonly AiAssistantRow[] }) => {
  const t = useTranslations("dashboard.visibility.ai");
  const withBookings = rows.some((row) => row.bookings !== undefined);

  if (rows.length === 0) {
    return <p className="text-muted-foreground text-body-m">{t("empty")}</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("table.assistant")}</TableHead>
          <TableHead className="text-right">{t("table.visits")}</TableHead>
          {withBookings && <TableHead className="text-right">{t("table.bookings")}</TableHead>}
          <TableHead className="text-right">{t("table.reads")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.assistant}>
            <TableCell>
              {row.assistant === "other"
                ? t("assistants.other")
                : AI_ASSISTANT_NAMES[row.assistant]}
            </TableCell>
            <TableCell className="text-right">{row.visits}</TableCell>
            {withBookings && <TableCell className="text-right">{row.bookings ?? 0}</TableCell>}
            <TableCell className="text-right">{row.hits}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};
