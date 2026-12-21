/** The app's one warmup of the tabs (warmup.ts), mounting each tab in the shell state. */
import { warmTab } from "./shell-state";
import { shellStore } from "./shell-store";
import { TabWarmup } from "./warmup";

export const tabWarmup = new TabWarmup({
  onWarmTab: (tab) => shellStore.update((state) => warmTab(state, tab)),
});
