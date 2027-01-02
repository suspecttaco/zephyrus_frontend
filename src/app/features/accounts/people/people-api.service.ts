import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import { map, of, switchMap, type Observable } from "rxjs";
import type {
    Contact,
    CollectBody,
    CollectContactBody,
    CreateContactBody,
    CreateDebtBody,
    DebtStatus,
    UpdateContactBody,
} from "./people-model";

export const PEOPLE_PAGE_SIZE = 20;
export const PEOPLE_PICKER_SIZE = 100;

export interface ContactsQuery {
    estado: "ACTIVE" | "ARCHIVED";
    buscar?: string;
    page: number;
    limit?: number;
}

export interface PersonalDebtsQuery {
    estado?: DebtStatus;
    contactId?: string;
    cuentaId?: string;
    page: number;
    limit?: number;
}

@Injectable({ providedIn: "root" })
export class PeopleApi {
    private readonly api = inject(ApiClient);

    contacts({ estado, buscar, page, limit = PEOPLE_PAGE_SIZE }: ContactsQuery) {
        return this.api.get("/contactos", {
            params: {
                query: {
                    estado,
                    sortBy: "name",
                    order: "asc",
                    limit,
                    page,
                    ...(buscar ? { buscar } : {}),
                },
            },
        });
    }

    // Las personas elegibles al registrar una deuda: hasta 200 activas en dos pedidos.
    activePeople(): Observable<Contact[]> {
        const page = (number: number) => this.contacts({ estado: "ACTIVE", page: number, limit: PEOPLE_PICKER_SIZE });
        return page(1).pipe(
            switchMap((first) =>
                first.totalPages > 1 ? page(2).pipe(map((second) => [...first.data, ...second.data])) : of(first.data),
            ),
        );
    }

    contact(id: string) {
        return this.api.get("/contactos/{id}", { params: { path: { id } } });
    }

    createContact(body: CreateContactBody) {
        return this.api.post("/contactos", { body });
    }

    updateContact(id: string, body: UpdateContactBody) {
        return this.api.patch("/contactos/{id}", { params: { path: { id } }, body });
    }

    archive(id: string) {
        return this.api.post("/contactos/{id}/archivar", { params: { path: { id } }, body: {} });
    }

    restore(id: string) {
        return this.api.post("/contactos/{id}/restaurar", { params: { path: { id } }, body: {} });
    }

    removeContact(id: string) {
        return this.api.delete("/contactos/{id}", { params: { path: { id } } });
    }

    receivable(id: string) {
        return this.api.get("/contactos/{id}/por-cobrar", { params: { path: { id } } });
    }

    collectContact(id: string, body: CollectContactBody, key: string) {
        return this.api.post("/contactos/{id}/cobros", {
            params: { path: { id } },
            body,
            headers: { "Idempotency-Key": key },
        });
    }

    summary() {
        return this.api.get("/deudas-personales/resumen");
    }

    debts({ estado, contactId, cuentaId, page, limit = PEOPLE_PAGE_SIZE }: PersonalDebtsQuery) {
        return this.api.get("/deudas-personales", {
            params: {
                query: {
                    sortBy: "createdAt",
                    order: "desc",
                    limit,
                    page,
                    ...(estado ? { estado } : {}),
                    ...(contactId ? { contactId } : {}),
                    ...(cuentaId ? { cuentaId } : {}),
                },
            },
        });
    }

    debt(id: string) {
        return this.api.get("/deudas-personales/{id}", { params: { path: { id } } });
    }

    // El servidor rechaza `sortBy` en los cobros: ya vienen los más recientes primero.
    collections(id: string, page: number) {
        return this.api.get("/deudas-personales/{id}/cobros", {
            params: { path: { id }, query: { page, limit: PEOPLE_PAGE_SIZE } },
        });
    }

    createDebt(body: CreateDebtBody, key: string) {
        return this.api.post("/deudas-personales", { body, headers: { "Idempotency-Key": key } });
    }

    collect(id: string, body: CollectBody, key: string) {
        return this.api.post("/deudas-personales/{id}/cobros", {
            params: { path: { id } },
            body,
            headers: { "Idempotency-Key": key },
        });
    }

    setDueDate(id: string, dueDate: string | null) {
        return this.api.patch("/deudas-personales/{id}/vencimiento", { params: { path: { id } }, body: { dueDate } });
    }

    cancelDebt(id: string) {
        return this.api.post("/deudas-personales/{id}/anular", { params: { path: { id } }, body: {} });
    }
}
