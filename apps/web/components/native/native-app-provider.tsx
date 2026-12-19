"use client";

import { createContext, type ReactNode } from "react";

import { BROWSER_CONTEXT, type NativeAppContext } from "@/lib/native/app-context";

export const NativeAppContextValue = createContext<NativeAppContext>(BROWSER_CONTEXT);

/**
 * Hands the context the server read from the request (lib/native/app-context.server.ts)
 * to client components, so their first render matches the server's: no web
 * chrome flashes before it hides in the app.
 */
export const NativeAppProvider = ({
  value,
  children,
}: {
  value: NativeAppContext;
  children: ReactNode;
}) => <NativeAppContextValue.Provider value={value}>{children}</NativeAppContextValue.Provider>;
