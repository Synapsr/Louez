import { router } from "expo-router";
import { useEffect } from "react";

import { CreateSheet } from "../components/create-sheet";
import { setCreateSheetOpen } from "../shell-state";
import { shellStore } from "../shell-store";

/** The Create sheet (a native sheet over the tabs). */
const CreateScreen = () => {
  useEffect(() => {
    shellStore.update((state) => setCreateSheetOpen(state, true));
    return () => shellStore.update((state) => setCreateSheetOpen(state, false));
  }, []);
  return <CreateSheet onClose={() => router.back()} />;
};

export default CreateScreen;
