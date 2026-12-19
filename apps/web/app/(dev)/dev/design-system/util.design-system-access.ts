import { env } from "@/env";

/** The design-system board mounts the Graphical editor and fixtures: local development only. */
export const isDesignSystemEnabled = (): boolean => env.NODE_ENV === "development";
