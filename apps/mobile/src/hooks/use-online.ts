import { useNetInfo } from "@react-native-community/netinfo";

/** False only when the system knows the phone is offline (unknown counts as online). */
export function useOnline(): boolean {
  return useNetInfo().isConnected !== false;
}
