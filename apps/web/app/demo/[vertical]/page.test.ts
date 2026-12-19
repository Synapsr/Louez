import assert from "node:assert/strict";
import { mock, test } from "node:test";

let standalone = false;
mock.module("@/lib/deployment", { namedExports: { isStandaloneMode: () => standalone } });
mock.module("next/navigation", {
  namedExports: {
    notFound: () => {
      throw new Error("not found");
    },
    redirect: (url: string) => {
      throw new Error(url);
    },
  },
});

async function visit(vertical: string) {
  const { default: page } = await import("./page");
  return page({
    params: Promise.resolve({ vertical }),
    searchParams: Promise.resolve({
      trade: "other",
      locale: "fr",
      ref_page: "/fr/tarifs",
      ref_cta: ["header", "essai & démo"],
    }),
  });
}

test("legacy links preserve language and campaign parameters, with the path deciding the trade", async () => {
  for (const trade of ["ski", "velo", "evenementiel"]) {
    await assert.rejects(visit(trade), {
      message: `/demo?trade=${trade}&locale=fr&ref_page=%2Ffr%2Ftarifs&ref_cta=header&ref_cta=essai+%26+d%C3%A9mo`,
    });
  }
});

test("unknown trades and standalone instances keep their 404", async () => {
  await assert.rejects(visit("unknown"), /not found/);
  standalone = true;
  try {
    await assert.rejects(visit("velo"), /not found/);
  } finally {
    standalone = false;
  }
});
