import type { FieldTree } from "@angular/forms/signals";

export function focusFirstInvalid(form: FieldTree<unknown>): void {
    const first = form().errorSummary().at(0);
    first?.fieldTree().focusBoundControl();
}
