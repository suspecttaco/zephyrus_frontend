import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { GlobalQuery } from "./all-movements-filters";
import type { ListQuery } from "./movement-filters";
import type { CreateMovementBody, UpdateMovementBody } from "./movement-model";

@Injectable({ providedIn: "root" })
export class MovementsApi {
    private readonly api = inject(ApiClient);

    list(accountId: string, query: ListQuery) {
        return this.api.get("/cuentas/{accountId}/movimientos", { params: { path: { accountId }, query } });
    }

    get(accountId: string, movementId: string) {
        return this.api.get("/cuentas/{accountId}/movimientos/{movementId}", {
            params: { path: { accountId, movementId } },
        });
    }

    listAll(query: GlobalQuery) {
        return this.api.get("/movimientos", { params: { query } });
    }

    create(accountId: string, body: CreateMovementBody) {
        return this.api.post("/cuentas/{accountId}/movimientos", { params: { path: { accountId } }, body });
    }

    update(accountId: string, movementId: string, body: UpdateMovementBody) {
        return this.api.put("/cuentas/{accountId}/movimientos/{movementId}", {
            params: { path: { accountId, movementId } },
            body,
        });
    }

    remove(accountId: string, movementId: string) {
        return this.api.delete("/cuentas/{accountId}/movimientos/{movementId}", {
            params: { path: { accountId, movementId } },
        });
    }
}
