import { inject, Injectable } from "@angular/core";
import { ActiveGroup } from "@app/core/groups";
import { ToastService } from "@app/shared";
import { GROUP_TEXTS } from "./groups-texts";

// Sin selector de hogar, abrir un grupo (o uno de sus enlaces) es la forma de cambiar de hogar activo.
@Injectable({ providedIn: "root" })
export class HouseholdActivation {
    private readonly active = inject(ActiveGroup);
    private readonly toasts = inject(ToastService);

    activate(group: { id: string; name: string }): void {
        if (this.active.activeId() === group.id) {
            return;
        }
        this.active.select(group.id);
        if (this.active.activeId() === group.id) {
            this.toasts.show({ variant: "info", message: GROUP_TEXTS.householdActivated(group.name) });
        }
    }
}
