import { Suspense } from "react";

import { MultiStoreLayoutContent } from "./multi-store-layout-content";

// Session, store memberships, and platform-admin status are request-bound.
export const instant = false;

const MultiStoreLayout = ({ children }: { children: React.ReactNode }) => {
  return (
    <Suspense fallback={<div className="theme-lagon bg-sidebar min-h-screen" />}>
      <MultiStoreLayoutContent>{children}</MultiStoreLayoutContent>
    </Suspense>
  );
};

export default MultiStoreLayout;
