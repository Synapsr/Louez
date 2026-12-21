import Link from "next/link";

import { getTranslations } from "next-intl/server";

import { Logo } from "@louez/ui";

import { LegalBackButton } from "./legal-back-button";

interface LegalPageProps {
  namespace: "legalPages.terms" | "legalPages.privacy";
  sectionCount: number;
}

export const LegalPage = async ({ namespace, sectionCount }: LegalPageProps) => {
  const t = await getTranslations(namespace);
  const tCommon = await getTranslations("legalPages");
  const tApp = await getTranslations("app");

  const sections = Array.from({ length: sectionCount }, (_, i) => i + 1);

  return (
    <div className="container mx-auto max-w-3xl px-xl py-[calc(var(--space-xxl)*4/3)] md:py-[calc(var(--space-xxl)*2)]">
      <div className="mb-[calc(var(--space-xxl)*4/3)] flex items-center justify-between">
        <LegalBackButton fallbackHref="/login" label={tCommon("back")} />
        <Link href="/" aria-label={tApp("name")}>
          <Logo className="h-6 w-auto" />
        </Link>
      </div>

      {/* Legal text reads as long-form: leading-relaxed overrides the body
          line height, kept in graphical/install/analyze-styles.mjs. */}
      <article className="space-y-[calc(var(--space-xxl)*4/3)]">
        <header className="space-y-l">
          <h1 className="text-display-xs font-heavy md:text-display-s">{t("title")}</h1>
          {/* Each document carries its own date: a change to one leaves the other's alone. */}
          <p className="text-muted-foreground text-body-m">{t("lastUpdated")}</p>
          <p className="text-muted-foreground text-body-l leading-relaxed">{t("intro")}</p>
        </header>

        <div className="space-y-[calc(var(--space-xxl)*4/3)]">
          {sections.map((n) => (
            <section key={n} className="space-y-m">
              <h2 className="text-body-xl font-heavy">{t(`s${n}.title`)}</h2>
              <p className="text-muted-foreground leading-relaxed whitespace-pre-line">
                {t(`s${n}.body`)}
              </p>
            </section>
          ))}
        </div>

        <footer className="edge-t-s pt-xxl">
          <p className="text-muted-foreground text-body-m">
            {tCommon("contactPrompt")}{" "}
            <a
              href={`mailto:${tCommon("contactEmail")}`}
              className="text-primary underline underline-offset-4"
            >
              {tCommon("contactEmail")}
            </a>
          </p>
        </footer>
      </article>
    </div>
  );
};
