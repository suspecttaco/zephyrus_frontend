import { createUnsavedChangesGuard } from "@app/shared";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

export const unsavedPaymentChangesGuard = createUnsavedChangesGuard(CUTOFF_TEXTS);
