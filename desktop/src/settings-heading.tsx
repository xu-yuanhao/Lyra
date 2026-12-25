import { Button } from "@/components/ui/button";
import { Field, FieldTitle } from "@/components/ui/field";
export function SettingsHeading({
  heading,
  label,
  id,
  disabled,
  onAdd,
}: {
  heading: React.ReactNode;
  label: string;
  id?: string;
  disabled?: boolean;
  onAdd?: () => void;
}) {
  return (
    <Field orientation="horizontal">
      <FieldTitle>{heading}</FieldTitle>
      {onAdd && (
        <Button
          id={id}
          type="button"
          size="sm"
          className="ml-auto"
          disabled={disabled}
          onClick={onAdd}
        >
          {label}
        </Button>
      )}
    </Field>
  );
}
