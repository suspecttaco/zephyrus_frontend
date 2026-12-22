import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { AdvanceInstallmentsBody, CreateInstallmentBody } from "./installment-model";
import type { InstallmentListQuery } from "./installment-filters";

@Injectable({ providedIn: "root" })
export class InstallmentsApi {
    private readonly api = inject(ApiClient);

    list(query: InstallmentListQuery) {
        return this.api.get("/compras-plazos", { params: { query } });
    }

    summary() {
        return this.api.get("/compras-plazos/resumen");
    }

    get(id: string) {
        return this.api.get("/compras-plazos/{id}", { params: { path: { id } } });
    }

    create(body: CreateInstallmentBody) {
        return this.api.post("/compras-plazos", { body });
    }

    pay(id: string) {
        return this.api.post("/compras-plazos/{id}/pagar", { params: { path: { id } }, body: {} });
    }

    advance(id: string, body: AdvanceInstallmentsBody) {
        return this.api.post("/compras-plazos/{id}/adelantar", { params: { path: { id } }, body });
    }

    cancel(id: string) {
        return this.api.post("/compras-plazos/{id}/cancelar", { params: { path: { id } }, body: {} });
    }
}
