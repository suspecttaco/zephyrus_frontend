import { Injectable, inject } from "@angular/core";
import { ApiClient, dataChanges, type components } from "@app/core/api";
import { firstValueFrom, type Observable } from "rxjs";

export type UserLimits = components["schemas"]["UserLimits"];
export type HouseholdLimits = components["schemas"]["HouseholdLimits"];

@Injectable({ providedIn: "root" })
export class LimitsService {
    private readonly api = inject(ApiClient);
    private readonly pending = new Map<string, Promise<unknown>>();

    // Cambia con cada escritura: quien muestra las cifras las vuelve a pedir.
    readonly version = dataChanges;

    mine(): Promise<UserLimits> {
        return this.shared("mine", this.api.get("/limites"));
    }

    household(groupId: string): Promise<HouseholdLimits> {
        return this.shared(
            `household:${groupId}`,
            this.api.get("/grupos/{id}/limites", { params: { path: { id: groupId } } }),
        );
    }

    // Varios avisos de la misma vista comparten la consulta en vuelo, salvo que entre medias haya habido una escritura.
    private shared<T>(name: string, request: Observable<T>): Promise<T> {
        const key = `${String(this.version())}:${name}`;
        const inFlight = this.pending.get(key);
        if (inFlight) {
            return inFlight as Promise<T>;
        }
        const promise: Promise<T> = firstValueFrom(request).finally(() => {
            this.pending.delete(key);
        });
        this.pending.set(key, promise);
        return promise;
    }
}
