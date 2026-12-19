/** The two doors onto the same e-mail-first flow: /login and /signup. */
export type AuthMode = "login" | "signup";

/**
 * The other door, with the same query: `callbackUrl`, an agent's signed OAuth request, `from`,
 * `ref` and `utm_*` all survive the switch. Only `error` stays behind: it belongs to the page it
 * was sent to. The path is fixed, so no query value can change where the link goes.
 */
export const authDoorHref = (target: "/login" | "/signup", params: URLSearchParams): string => {
  const query = new URLSearchParams(params);
  query.delete("error");
  const search = query.toString();
  return search ? `${target}?${search}` : target;
};
