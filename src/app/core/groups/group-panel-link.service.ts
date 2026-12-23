import { computed, inject, Injectable } from "@angular/core";
import { ActiveGroup } from "./active-group.service";

// Destino de «Volver al grupo»: el panel del hogar activo, o la lista de grupos si no hay ninguno.
@Injectable({ providedIn: "root" })
export class GroupPanelLink {
    private readonly active = inject(ActiveGroup);

    readonly commands = computed<readonly string[]>(() => {
        const id = this.active.activeId();
        return id === null ? ["/grupo"] : ["/grupo", id];
    });

    readonly url = computed(() => this.commands().join("/").replace("//", "/"));
}
