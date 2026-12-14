import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { CreateCardPaymentBody } from "./cutoff-model";

export interface CycleQuery {
    cutOffDate?: string;
    page: number;
    limit: number;
}

export interface PaymentsQuery {
    page: number;
    limit: number;
}

@Injectable({ providedIn: "root" })
export class CutoffsApi {
    private readonly api = inject(ApiClient);

    list() {
        return this.api.get("/cuentas/cortes");
    }

    cycle(id: string, { cutOffDate, page, limit }: CycleQuery) {
        const query: { page: number; limit: number; cutOffDate?: string } = { page, limit };
        if (cutOffDate !== undefined && cutOffDate !== "") {
            query.cutOffDate = cutOffDate;
        }
        return this.api.get("/cuentas/{id}/ciclos", { params: { path: { id }, query } });
    }

    payments(id: string, { page, limit }: PaymentsQuery) {
        return this.api.get("/cuentas/{id}/pagos", { params: { path: { id }, query: { page, limit } } });
    }

    pay(id: string, body: CreateCardPaymentBody) {
        return this.api.post("/cuentas/{id}/pagos", { params: { path: { id } }, body });
    }
}
