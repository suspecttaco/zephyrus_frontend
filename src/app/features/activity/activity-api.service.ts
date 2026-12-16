import { Injectable, inject } from "@angular/core";
import { ApiClient, type components } from "@app/core/api";

export const ACTIVITY_PAGE_SIZE = 20;

export type DomainEvent = components["schemas"]["DomainEvent"];
export type DomainEventPage = components["schemas"]["DomainEventPage"];
export type DomainAggregate = components["schemas"]["DomainAggregate"];

export interface ActivityQuery {
    grupo: string;
    agregado?: DomainAggregate | null;
    from?: string;
    page: number;
}

@Injectable({ providedIn: "root" })
export class ActivityApi {
    private readonly api = inject(ApiClient);

    list({ grupo, agregado, from, page }: ActivityQuery) {
        return this.api.get("/eventos", {
            params: {
                query: {
                    grupo,
                    page,
                    limit: ACTIVITY_PAGE_SIZE,
                    ...(agregado ? { agregado } : {}),
                    ...(from === undefined ? {} : { from }),
                },
            },
        });
    }
}
