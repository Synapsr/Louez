import { useTranslations } from "next-intl";

import { cn, stripHtml } from "@louez/utils";

import type { OnlineStoreDevice } from "../online-store.constants";
import type { OnlineStoreFormValues } from "../util.online-store-form";
import { SketchBar } from "./sketch-bar";
import type { SketchPalette } from "./sketch-palette";

interface SketchSeoPageProps {
  palette: SketchPalette;
  device: OnlineStoreDevice;
  values: OnlineStoreFormValues;
  name: string;
  /** The public host, `slug.domain`. */
  host: string;
}

/**
 * Not a storefront page but what search engines and messaging apps make of
 * it: a Google result and a share card at their real sizes, both built
 * from the identity and the share image, so the favicon, the tagline and
 * the photo are checked where they end up.
 */
export const SketchSeoPage = ({ palette: p, device, values, name, host }: SketchSeoPageProps) => {
  const t = useTranslations("dashboard.onlineStore.sketch");
  const { identity, home, seo } = values;
  const phone = device === "phone";
  const description = stripHtml(identity.tagline).trim() || stripHtml(identity.description).trim();
  const icon = identity.faviconUrl ?? identity.logoUrl;
  const image = seo.shareImageUrl ?? home.heroImages[0] ?? null;

  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-2xl flex-col gap-[calc(var(--space-xxl)*5/3)]",
        phone
          ? "px-xl py-[calc(var(--space-xxl)*4/3)]"
          : "px-[calc(var(--space-xxl)*4/3)] py-[calc(var(--space-xxl)*2)]",
      )}
      data-slot="sketch-seo"
    >
      <section className="flex flex-col gap-l">
        <p className={cn("text-body-s font-medium tracking-wider uppercase", p.textSoft)}>
          {t("googleResult")}
        </p>
        <div className={cn("flex flex-col gap-m corner-xl edge-s p-xxl", p.line, p.surface)}>
          <div className="flex items-center gap-l">
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center overflow-hidden corner-full edge-s",
                p.line,
                p.fillSoft,
              )}
            >
              {icon ? (
                <img src={icon} alt="" className="h-full w-full object-contain p-xxs" />
              ) : (
                <span className={cn("text-body-s font-heavy", p.textSoft)}>
                  {name.charAt(0).toUpperCase()}
                </span>
              )}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className={cn("truncate text-body-m", p.text)}>{name}</span>
              <span className={cn("truncate text-body-s", p.textSoft)}>{host}</span>
            </span>
          </div>
          <p className="truncate text-body-xl text-[#1a0dab] dark:text-[#8ab4f8]">{name}</p>
          {description ? (
            <p className={cn("line-clamp-2 text-body-m", p.textSoft)}>{description}</p>
          ) : (
            <div className="flex flex-col gap-m">
              <SketchBar className={cn("h-3 w-full", p.fill)} />
              <SketchBar className={cn("h-3 w-2/3", p.fill)} />
            </div>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-l">
        <p className={cn("text-body-s font-medium tracking-wider uppercase", p.textSoft)}>
          {t("shareCard")}
        </p>
        <div className={cn("overflow-hidden corner-xl edge-s", p.line, p.surface)}>
          <div className={cn("relative aspect-[1.91/1]", p.fillSoft)}>
            {image ? (
              <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <span className={cn("text-body-m", p.textSoft)}>{t("noShareImage")}</span>
              </div>
            )}
          </div>
          <div className={cn("flex flex-col gap-xs edge-t-s p-xl", p.line)}>
            <span className={cn("truncate text-body-s uppercase", p.textSoft)}>{host}</span>
            <span className={cn("truncate text-body-l font-heavy", p.text)}>{name}</span>
            {description ? (
              <span className={cn("line-clamp-1 text-body-m", p.textSoft)}>{description}</span>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
};
