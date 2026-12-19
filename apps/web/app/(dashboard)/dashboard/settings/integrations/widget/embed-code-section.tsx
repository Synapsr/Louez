"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";

import { ExternalLinkIcon } from "@louez/ui/icons";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { CopyButton } from "@/components/ui/copy-button";
import { EMBED_INITIAL_HEIGHT } from "@/lib/embed/embed-widget.constants";
import { readEmbedResizeHeight } from "@/lib/embed/util.embed-messaging";
import { buildEmbedSnippet } from "@/lib/embed/util.embed-snippet";

interface EmbedCodeSectionProps {
  embedUrl: string;
  storeName: string;
}

export function EmbedCodeSection({ embedUrl, storeName }: EmbedCodeSectionProps) {
  const t = useTranslations("dashboard.settings.embed");
  const previewIframeRef = useRef<HTMLIFrameElement>(null);

  // Auto-resize preview iframe via postMessage from embed
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const height = readEmbedResizeHeight(event.data);
      if (height !== null && previewIframeRef.current) {
        previewIframeRef.current.style.height = `${height}px`;
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const embedSnippet = buildEmbedSnippet({
    embedUrl,
    iframeTitle: t("iframeTitle", { storeName }),
    variant: "auto",
  });

  return (
    <div className="space-y-xl sm:space-y-xxl">
      <SettingsSection title={t("preview")} description={t("previewDescription")}>
        {/* A subtle zone, not a frame inside the card. */}
        <div className="bg-muted flex justify-center corner-l p-l sm:p-xxl">
          <iframe
            ref={previewIframeRef}
            src={embedUrl}
            width="100%"
            height={EMBED_INITIAL_HEIGHT}
            style={{
              border: "none",
              borderRadius: "var(--radius-xl)",
              maxWidth: "600px",
              transition: "height 0.3s ease",
            }}
            title={t("iframeTitle", { storeName })}
          />
        </div>
      </SettingsSection>

      <SettingsSection
        title={t("code")}
        description={t("codeDescription")}
        // Copying is what one comes here for: the button heads the card,
        // above the code, never over it.
        action={
          <CopyButton
            value={embedSnippet}
            label={t("copy")}
            copiedLabel={t("copied")}
            size="sm"
            variant="outline"
            className="w-full @lg/section:w-auto"
          />
        }
      >
        {/* The snippet wraps (the long URL breaks where it must) rather than
            scrolling sideways: it is read here and copied with the button. */}
        <pre className="bg-muted text-muted-foreground corner-m p-xl text-body-s whitespace-pre-wrap [overflow-wrap:anywhere] sm:text-body-m">
          <code>{embedSnippet}</code>
        </pre>

        <SettingsRow
          layout="stack"
          label={t("directLink")}
          description={t("directLinkDescription")}
          control={
            <a
              href={embedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-ink min-w-0 text-body-m break-all hover:underline"
            >
              {embedUrl}
              <ExternalLinkIcon
                className="ms-xs inline h-3.5 w-3.5 align-[-2px]"
                aria-hidden="true"
              />
            </a>
          }
        />
      </SettingsSection>
    </div>
  );
}
