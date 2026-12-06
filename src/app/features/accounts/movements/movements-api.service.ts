import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { ListQuery } from "./movement-filters";
import type { CreateMovementBody } from "./movement-model";

@Injectable({ providedIn: "root" })
export class MovementsApi {
    private readonly api = inject(ApiClient);

    list(accountId: string, query: ListQuery) {
        return this.api.get("/accounts/{accountId}/movements", { params: { path: { accountId }, query } });
    }

    create(accountId: string, body: CreateMovementBody) {
        return this.api.post("/accounts/{accountId}/movements", { params: { path: { accountId } }, body });
    }
}
