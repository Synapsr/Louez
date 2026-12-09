/**
 * The status change's refusal when the store requires an inventory
 * inspection that was not recorded (`INSPECTION_REQUIRED`): which one, a
 * departure or a return inspection. Null for any other error. No server import.
 */
export const readInspectionRequiredRefusal = (error: unknown): "departure" | "return" | null => {
  if (!(error instanceof Error)) return null;
  const data: unknown = "data" in error ? error.data : undefined;
  if (!data || typeof data !== "object" || !("code" in data) || !("details" in data)) return null;
  if (data.code !== "INSPECTION_REQUIRED") return null;
  const { details } = data;
  if (!details || typeof details !== "object" || !("type" in details)) return null;
  return details.type === "departure" || details.type === "return" ? details.type : null;
};
