/** Owners of demo stores (apps/web lib/demo/constants.ts): `visiteur-<id>@demo.example`. */
const DEMO_OWNER_EMAIL_SUFFIX = "@demo.example";

/**
 * Whether a sign-in may set the last-used method cookie. A demo store's « Essayer » signs its
 * throwaway owner in from the server, by e-mail and password: that is not the visitor's own
 * method, so it must not reorder their sign-in page.
 */
export const shouldRememberLoginMethod = (ctx: { path?: string; body?: unknown }): boolean => {
  if (ctx.path !== "/sign-in/email") return true;
  const email: unknown =
    typeof ctx.body === "object" && ctx.body !== null
      ? Object.getOwnPropertyDescriptor(ctx.body, "email")?.value
      : undefined;
  return !(typeof email === "string" && email.toLowerCase().endsWith(DEMO_OWNER_EMAIL_SUFFIX));
};
