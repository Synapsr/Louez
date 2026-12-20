// The company settings have their own address so that, on a phone, the settings
// root can show the list of settings pages (iOS-style) and this one the content.
// On a computer the root still opens straight onto the company settings.

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export { default } from "../page";
