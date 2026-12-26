import type { ProcessorManifest } from "../manifest";

export const mercadopagoManifest: ProcessorManifest<"mercadopago"> = {
  key: "mercadopago",
  name: "Mercado Pago",
  means: ["card", { brand: "Pix", currency: "BRL" }, "bank"],
  deposit: "refund",
  credentials: [
    {
      name: "accessToken",
      label: "Access Token",
      secret: true,
      placeholder: "APP_USR-…",
      // The older TEST- tokens are left out: the Orders API refuses them, and a test token
      // of an application made for it starts with APP_USR- too.
      pattern: /^APP_USR-\d{10,}-[\w-]{20,}$/,
    },
  ],
  signUpUrl: "https://www.mercadopago.com/",
  // Both addresses lead to the visitor's own country: each has its own site.
  keyUrl: () => "https://www.mercadopago.com/developers/panel/app",
  keyPath: "Integrations → your application → Credentials → Production",
  paymentsUrl: "https://www.mercadopago.com/",
  // www.mercadopago.com.ar/developers/en/docs/checkout-pro-orders/overview, "Availability by
  // country", each with its currency of api.mercadolibre.com/sites.
  currencies: new Set(["ARS", "BRL", "CLP", "COP", "MXN", "PEN", "UYU"]),
  // api.mercadolibre.com/currencies: no decimal in COP.
  wholeUnits: new Set(["COP"]),
  countries: new Set(["BR", "MX", "AR", "CL", "CO", "PE", "UY"]),
  checksWebsite: false,
  beta: true,
};
