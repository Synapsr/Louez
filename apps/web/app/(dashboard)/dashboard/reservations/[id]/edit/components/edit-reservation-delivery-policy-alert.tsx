import { Alert, AlertDescription } from "@louez/ui";
import { TriangleAlertIcon } from "@louez/ui/icons";

interface EditReservationDeliveryPolicyAlertProps {
  /** Why the products refuse the legs as edited; nothing when they take them. */
  message: string | null;
}

/** The refusal an edit's legs get from its products: the edit cannot be saved while it shows. */
export const EditReservationDeliveryPolicyAlert = ({
  message,
}: EditReservationDeliveryPolicyAlertProps) =>
  message ? (
    <Alert variant="error">
      <TriangleAlertIcon />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  ) : null;
