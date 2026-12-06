import { createUnsavedChangesGuard } from "@app/shared";
import { MOVEMENT_TEXTS } from "./movements-texts";

export const unsavedMovementChangesGuard = createUnsavedChangesGuard(MOVEMENT_TEXTS);
