import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { createUnsavedChangesGuard, ToastService, type UnsavedChangesTexts } from "@app/shared";
import { canWritePeople } from "./people-model";
import { PEOPLE_TEXTS } from "./people-texts";

// El destino y el aviso salen de `data.readOnly`: el alta de persona vuelve a la lista de personas y el alta de deuda a la de deudas.
export const peopleWriteGuard: CanActivateFn = (route) => {
    if (canWritePeople(inject(AuthService).role())) {
        return true;
    }
    const forDebt = route.data["readOnly"] === "debt";
    inject(ToastService).show({
        variant: "warning",
        message: forDebt ? PEOPLE_TEXTS.readOnlyDebtForm : PEOPLE_TEXTS.readOnlyPersonForm,
    });
    return inject(Router).createUrlTree(forDebt ? ["/contactos/deudas"] : ["/contactos"]);
};

const PERSON_DISCARD: UnsavedChangesTexts = {
    discardTitle: PEOPLE_TEXTS.person.discardTitle,
    discardMessage: PEOPLE_TEXTS.person.discardMessage,
    discardConfirm: PEOPLE_TEXTS.person.discardConfirm,
    discardCancel: PEOPLE_TEXTS.person.discardCancel,
};

const DEBT_DISCARD: UnsavedChangesTexts = {
    discardTitle: PEOPLE_TEXTS.form.discardTitle,
    discardMessage: PEOPLE_TEXTS.form.discardMessage,
    discardConfirm: PEOPLE_TEXTS.form.discardConfirm,
    discardCancel: PEOPLE_TEXTS.form.discardCancel,
};

export const unsavedPersonGuard = createUnsavedChangesGuard(PERSON_DISCARD);
export const unsavedDebtGuard = createUnsavedChangesGuard(DEBT_DISCARD);
