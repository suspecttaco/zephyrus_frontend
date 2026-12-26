import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { CreateAccountBody, UpdateAccountBody } from "./account-model";

@Injectable({ providedIn: "root" })
export class AccountsApi {
    private readonly api = inject(ApiClient);

    list() {
        return this.api.get("/cuentas");
    }

    get(id: string) {
        return this.api.get("/cuentas/{id}", { params: { path: { id } } });
    }

    summary(id: string) {
        return this.api.get("/cuentas/{id}/resumen", { params: { path: { id } } });
    }

    create(body: CreateAccountBody) {
        return this.api.post("/cuentas", { body });
    }

    update(id: string, body: UpdateAccountBody) {
        return this.api.put("/cuentas/{id}", { params: { path: { id } }, body });
    }

    remove(id: string) {
        return this.api.delete("/cuentas/{id}", { params: { path: { id } } });
    }
}
