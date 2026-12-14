import { createUnsavedChangesGuard } from "@app/shared";
import { INSTALLMENT_TEXTS } from "./installments-texts";

export const unsavedInstallmentChangesGuard = createUnsavedChangesGuard(INSTALLMENT_TEXTS);
