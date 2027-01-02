import type { UnsavedChangesTexts } from "@app/shared/guards/unsaved-changes.guard";

export const CONTACT_DISCARD_TEXTS: UnsavedChangesTexts = {
    discardTitle: "¿Salir sin guardar?",
    discardMessage: "Lo que escribiste se perderá.",
    discardConfirm: "Salir",
    discardCancel: "Seguir aquí",
};

export const BULK_COLLECT_DISCARD_TEXTS: UnsavedChangesTexts = {
    discardTitle: "¿Salir sin cobrar?",
    discardMessage: "Lo que cambiaste se perderá.",
    discardConfirm: "Salir",
    discardCancel: "Seguir aquí",
};
