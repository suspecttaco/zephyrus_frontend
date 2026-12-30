import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { AdvanceInstallmentsBody, CreateInstallmentBody, EditPurchaseBody } from "./installment-model";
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

    preview(body: CreateInstallmentBody) {
        return this.api.post("/compras-plazos/simular", { body });
    }

    edit(id: string, body: EditPurchaseBody) {
        return this.api.patch("/compras-plazos/{id}", { params: { path: { id } }, body });
    }

    previewEdit(id: string, body: EditPurchaseBody) {
        return this.api.post("/compras-plazos/{id}/simular", { params: { path: { id } }, body });
    }

    previewPostingDate(id: string, postedDate: string) {
        return this.api.post("/compras-plazos/{id}/fecha-asiento/simular", {
            params: { path: { id } },
            body: { postedDate },
        });
    }

    changePostingDate(id: string, postedDate: string) {
        return this.api.put("/compras-plazos/{id}/fecha-asiento", { params: { path: { id } }, body: { postedDate } });
    }

    advance(id: string, body: AdvanceInstallmentsBody) {
        return this.api.post("/compras-plazos/{id}/adelantar", { params: { path: { id } }, body });
    }

    cancel(id: string) {
        return this.api.post("/compras-plazos/{id}/cancelar", { params: { path: { id } }, body: {} });
    }
}
