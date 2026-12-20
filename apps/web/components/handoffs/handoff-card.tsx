import {
  Alert,
  AlertDescription,
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@louez/ui";
import { TriangleAlertIcon } from "@louez/ui/icons";

interface HandoffCardProps {
  title: string;
  /** One or two sentences under the title; none when the title says it all. */
  description?: React.ReactNode;
  /** A note under the description, such as a provider that did not answer. */
  note?: string | null;
  /** The form or button that moves the step on; none on a closing page. */
  children?: React.ReactNode;
}

/** The one card of a handoff page: what this step is, and what to do now. */
export const HandoffCard = ({ title, description, note, children }: HandoffCardProps) => (
  <Card>
    <CardHeader className="space-y-m p-xxl sm:p-xxl">
      <CardTitle className="text-body-xl">{title}</CardTitle>
      {description && <CardDescription>{description}</CardDescription>}
      {note && (
        <Alert variant="error">
          <TriangleAlertIcon />
          <AlertDescription>{note}</AlertDescription>
        </Alert>
      )}
    </CardHeader>
    {children && (
      <CardFooter className="flex flex-col gap-m p-xxl pt-zero sm:flex-row sm:justify-end sm:p-xxl sm:pt-zero">
        {children}
      </CardFooter>
    )}
  </Card>
);
