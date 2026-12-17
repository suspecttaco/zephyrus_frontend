import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import { LI_PAGE_SIZE, type PageQuery } from "./loans-api.service";
import type { CreateContributionBody, CreateInvestmentBody, CreateReturnBody } from "./loans-investments-model";

// Ninguna escritura de inversiones admite `Idempotency-Key`: el servidor la ignora y duplicaría el registro.
@Injectable({ providedIn: "root" })
export class InvestmentsApi {
    private readonly api = inject(ApiClient);

    list(groupId: string, { page, limit = LI_PAGE_SIZE }: PageQuery) {
        return this.api.get("/inversiones", {
            params: { query: { grupo: groupId, sortBy: "createdAt", order: "desc", limit, page } },
        });
    }

    get(id: string) {
        return this.api.get("/inversiones/{id}", { params: { path: { id } } });
    }

    create(body: CreateInvestmentBody) {
        return this.api.post("/inversiones", { body });
    }

    contributions(id: string, { page, limit = LI_PAGE_SIZE }: PageQuery) {
        return this.api.get("/inversiones/{id}/aportes", {
            params: { path: { id }, query: { sortBy: "createdAt", order: "desc", limit, page } },
        });
    }

    contribute(id: string, body: CreateContributionBody) {
        return this.api.post("/inversiones/{id}/aportes", { params: { path: { id } }, body });
    }

    returns(id: string, { page, limit = LI_PAGE_SIZE }: PageQuery) {
        return this.api.get("/inversiones/{id}/rendimientos", {
            params: { path: { id }, query: { sortBy: "createdAt", order: "desc", limit, page } },
        });
    }

    registerReturn(id: string, body: CreateReturnBody) {
        return this.api.post("/inversiones/{id}/rendimientos", { params: { path: { id } }, body });
    }
}
