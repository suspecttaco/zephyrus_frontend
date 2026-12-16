import { Injectable, inject } from "@angular/core";
import { Block } from "@app/shared";
import { PeopleApi } from "./people-api.service";
import type { ContactPage } from "./people-model";
import type { ListParams } from "./people-params";

// Vive con la lista de personas: se destruye al salir y siempre pide de nuevo al volver.
@Injectable()
export class PeopleListState {
    private readonly api = inject(PeopleApi);

    readonly people = new Block<ContactPage>();

    load(params: ListParams): void {
        this.people.load(this.api.contacts(this.query(params)));
    }

    private query(params: ListParams) {
        return {
            estado: params.state === "archivadas" ? ("ARCHIVED" as const) : ("ACTIVE" as const),
            buscar: params.search,
            page: params.page,
        };
    }
}
