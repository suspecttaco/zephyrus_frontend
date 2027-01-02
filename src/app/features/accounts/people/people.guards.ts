import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { ToastService } from "@app/shared";
import { canWritePeople } from "./people-model";
import { PEOPLE_TEXTS } from "./people-texts";

// El destino y el aviso salen de `data.readOnly`: el alta de persona vuelve a la lista de personas y el alta de deuda a la de deudas.
export const peopleWriteGuard: CanActivateFn = (route) => {
    if (canWritePeople(inject(AuthService).role())) {
        return true;
    }
    if (route.data["readOnly"] === "collect") {
        inject(ToastService).show({ variant: "warning", message: PEOPLE_TEXTS.readOnlyCollectForm });
        return inject(Router).createUrlTree(["/contactos", route.paramMap.get("id")]);
    }
    const forDebt = route.data["readOnly"] === "debt";
    inject(ToastService).show({
        variant: "warning",
        message: forDebt ? PEOPLE_TEXTS.readOnlyDebtForm : PEOPLE_TEXTS.readOnlyPersonForm,
    });
    return inject(Router).createUrlTree(forDebt ? ["/contactos/deudas"] : ["/contactos"]);
};
