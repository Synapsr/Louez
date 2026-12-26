import type { ProcessorManifest } from "../manifest";

export const razorpayManifest: ProcessorManifest<"razorpay"> = {
  key: "razorpay",
  name: "Razorpay",
  means: [{ brand: "UPI", currency: "INR" }, "card", { brand: "Netbanking", currency: "INR" }],
  deposit: "refund",
  credentials: [
    {
      name: "keyId",
      label: "Key ID",
      secret: false,
      placeholder: "rzp_live_…",
      pattern: /^rzp_(live|test)_[A-Za-z0-9]{8,}$/,
    },
    {
      name: "keySecret",
      label: "Key Secret",
      secret: true,
      placeholder: "",
      pattern: /^[A-Za-z0-9]{16,}$/,
    },
  ],
  signUpUrl: "https://dashboard.razorpay.com/signup",
  keyUrl: () => "https://dashboard.razorpay.com/app/website-app-settings/api-keys",
  keyPath: "Account & Settings → API Keys",
  paymentsUrl: "https://dashboard.razorpay.com/app/payments",
  currencies: new Set(["INR", "MYR", "SGD", "USD"]),
  countries: new Set(["IN", "MY", "SG", "US"]),
  checksWebsite: true,
  beta: true,
};
