"use client";

import { useEffect, useState } from "react";

import { log } from "evlog/next/client";

const QR_SIZE = 480;

/**
 * A signing link's QR code, drawn in the browser as a PNG object URL; null
 * while it draws, and without a link.
 */
export const useSigningLinkQrCode = (url: string | null) => {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    setCode(null);
    if (!url) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    const draw = async () => {
      // The library touches `window` when it loads: only in the browser.
      const { default: QRCodeStyling } = await import("qr-code-styling");
      const qr = new QRCodeStyling({
        type: "canvas",
        width: QR_SIZE,
        height: QR_SIZE,
        margin: 0,
        data: url,
        qrOptions: { errorCorrectionLevel: "M" },
        dotsOptions: { color: "#000000" },
        backgroundOptions: { color: "#ffffff" },
      });
      const blob = await qr.getRawData("png");
      if (!(blob instanceof Blob)) throw new Error("qr-code-styling returned no PNG");
      return URL.createObjectURL(blob);
    };
    draw()
      .then((drawn) => {
        if (cancelled) return URL.revokeObjectURL(drawn);
        objectUrl = drawn;
        setCode(drawn);
      })
      .catch((error: unknown) =>
        log.warn({ action: "signing_link_qr_failed", error: String(error) }),
      );
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  return code;
};
