import { Suspense } from "react";

import { AdminLayoutContent } from "./admin-layout-content";

// The platform-admin authorization gate must resolve before rendering.
export const instant = false;

const AdminLayout = ({ children }: { children: React.ReactNode }) => {
  return (
    <Suspense fallback={<div className="theme-lagon min-h-screen bg-muted" />}>
      <AdminLayoutContent>{children}</AdminLayoutContent>
    </Suspense>
  );
};

export default AdminLayout;
