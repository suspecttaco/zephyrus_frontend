import type { UnsavedChangesTexts } from "@app/shared/guards/unsaved-changes.guard";

export const INSTALLMENT_DISCARD_TEXTS: UnsavedChangesTexts = {
    discardTitle: "¿Descartar la compra a plazos?",
    discardMessage: "Los datos de la compra no se han guardado.",
    discardConfirm: "Descartar",
    discardCancel: "Seguir editando",
};

export const INSTALLMENT_EDIT_DISCARD_TEXTS: UnsavedChangesTexts = {
    discardTitle: "¿Descartar los cambios?",
    discardMessage: "Los cambios de la compra no se han guardado.",
    discardConfirm: "Descartar",
    discardCancel: "Seguir editando",
};
