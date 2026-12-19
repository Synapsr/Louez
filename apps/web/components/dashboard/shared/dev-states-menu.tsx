"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { FlaskConical } from "lucide-react";

import {
  Button,
  Menu,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "@louez/ui";

import { DEV_STATE_PARAM } from "./util.dev-states";

/**
 * Development only, in a page's header: shows the page in each of its states
 * (sample data, a missing or a partial one) through `?devState=`. Never
 * rendered in production, hence the labels in English, written by the page.
 */
export const DevStatesMenu = <State extends string>({
  state,
  labels,
}: {
  state: State | "real";
  /** Each state's label, in the menu's order; `real` goes first, on its own. */
  labels: Record<State, string>;
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const states = Object.keys(labels) as State[];

  const choose = (next: State | "real") => {
    const params = new URLSearchParams(searchParams);
    if (next === "real") params.delete(DEV_STATE_PARAM);
    else params.set(DEV_STATE_PARAM, next);
    // Another state, another data set: the page starts over.
    params.delete("page");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  return (
    <Menu>
      <MenuTrigger
        render={<Button variant={state === "real" ? "outline" : "secondary"} size="sm" />}
      >
        <FlaskConical />
        {state === "real" ? "Dev states" : labels[state]}
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuRadioGroup value={state} onValueChange={(value) => choose(value as State | "real")}>
          <MenuRadioItem value="real" closeOnClick>
            Real data
          </MenuRadioItem>
          <MenuSeparator />
          {states.map((option) => (
            <MenuRadioItem key={option} value={option} closeOnClick>
              {labels[option]}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
};
