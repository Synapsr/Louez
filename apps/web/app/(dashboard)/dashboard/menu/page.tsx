import { DashboardMenu } from "@/components/dashboard/menu/dashboard-menu";

/**
 * Everything the sidebar holds, as one list: the « Menu » tab of the phone
 * app. Its data is the dashboard layout's (the sidebar's), nothing is loaded
 * here.
 */
export default function MenuPage() {
  return <DashboardMenu />;
}
