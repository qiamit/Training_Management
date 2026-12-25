import type { TrainingProgramme } from "@/lib/firebase/types";
import { formatInrShort } from "@/lib/invoices/money";
import { TRAINING_MODES } from "@/lib/meetings/links";

export type RequestableProgramme = Pick<
  TrainingProgramme,
  "id" | "title" | "duration_hours" | "delivery_mode" | "price_cents"
>;

export const REQUESTABLE_PROGRAMME_COLUMNS =
  "id, title, duration_hours, delivery_mode, price_cents";

/** Length, mode and price of the programme chosen in a training request form. */
export function ProgrammeFacts({
  programme,
}: {
  programme: RequestableProgramme | undefined;
}) {
  if (!programme) return null;
  const hours = programme.duration_hours;
  const facts = [
    hours ? `${hours} ${hours === 1 ? "hour" : "hours"}` : null,
    TRAINING_MODES.find((m) => m.value === programme.delivery_mode)?.label,
    // 0 can also mean that the price is not decided yet, so it is not shown.
    programme.price_cents > 0
      ? `${formatInrShort(programme.price_cents)} per person before GST`
      : null,
  ].filter(Boolean);
  if (facts.length === 0) return null;
  return <p className="text-sm text-slate-600">{facts.join(" · ")}</p>;
}
