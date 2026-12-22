"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
// Import translations directly since this component renders outside NextIntlProvider
import messages from "@/messages/fr.json";

import { isStaleBuildError } from "@/lib/app-version/stale-build";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Global error:", error);
  }, [error]);

  const t = messages.errors;
  // An older build than the server's (lib/app-version) only recovers by loading the new one.
  const retry = isStaleBuildError(error) ? () => window.location.reload() : reset;

  // Renders outside the app's theme (its own <html>, no tokens loaded), so
  // the colours stay literal; keep them in step with the theme by hand.
  return (
    <html lang="fr">
      <body>
        <div className="flex min-h-screen items-center justify-center bg-gray-50 p-xl">
          <div className="text-center max-w-md">
            <div className="mx-auto mb-xxl flex h-16 w-16 items-center justify-center corner-full bg-red-100">
              <AlertTriangle className="h-8 w-8 text-red-600" />
            </div>
            <h1 className="text-body-xxl font-heavy text-gray-900 mb-m">{t.criticalError}</h1>
            <p className="text-gray-600 mb-xxl">{t.criticalErrorMessage}</p>
            <button
              onClick={retry}
              className="inline-flex items-center justify-center corner-m bg-blue-600 px-xxl py-l text-body-m font-medium text-white hover:bg-blue-700 transition-colors"
            >
              <RefreshCw className="mr-m h-4 w-4" />
              {t.reloadPage}
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
