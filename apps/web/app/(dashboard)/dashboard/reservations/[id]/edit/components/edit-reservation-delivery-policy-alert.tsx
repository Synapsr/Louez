interface EditReservationDeliveryPolicyAlertProps {
  /** Why the products refuse the legs as edited; nothing when they take them. */
  message: string | null;
}

/** The refusal an edit's legs get from its products: the edit cannot be saved while it shows. */
export const EditReservationDeliveryPolicyAlert = ({
  message,
}: EditReservationDeliveryPolicyAlertProps) =>
  message ? (
    <div role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
      {message}
    </div>
  ) : null;
