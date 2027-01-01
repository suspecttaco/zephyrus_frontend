import { Injectable, inject } from "@angular/core";
import { ApiClient } from "@app/core/api";
import type { CreateReleaseNoteBody, ReleaseNoteStatus, UpdateReleaseNoteBody } from "./release-note-model";

export const RELEASE_NOTES_PAGE_SIZE = 20;

export interface ManagedReleaseNotesQuery {
    page: number;
    order: "asc" | "desc";
    estado?: ReleaseNoteStatus;
}

@Injectable({ providedIn: "root" })
export class ReleaseNotesApi {
    private readonly api = inject(ApiClient);

    list(page: number) {
        return this.api.get("/novedades", { params: { query: { page, limit: RELEASE_NOTES_PAGE_SIZE } } });
    }

    pending() {
        return this.api.get("/novedades/pendientes");
    }

    markSeen(through: string) {
        return this.api.put("/novedades/vista", { body: { through } });
    }

    listManaged({ page, order, estado }: ManagedReleaseNotesQuery) {
        return this.api.get("/novedades/gestion", {
            params: { query: { page, limit: RELEASE_NOTES_PAGE_SIZE, order, ...(estado ? { estado } : {}) } },
        });
    }

    create(body: CreateReleaseNoteBody) {
        return this.api.post("/novedades/gestion", { body });
    }

    update(id: string, body: UpdateReleaseNoteBody) {
        return this.api.patch("/novedades/gestion/{id}", { params: { path: { id } }, body });
    }

    remove(id: string) {
        return this.api.delete("/novedades/gestion/{id}", { params: { path: { id } } });
    }
}
