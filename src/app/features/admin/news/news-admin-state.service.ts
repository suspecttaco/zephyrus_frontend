import { Injectable, effect, inject, signal, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import type { ManagedReleaseNote, ManagedReleaseNotePage } from "@app/core/release-notes/release-note-model";
import { ReleaseNotesApi, type ManagedReleaseNotesQuery } from "@app/core/release-notes/release-notes-api.service";
import { AdminAccess } from "../admin-access.service";
import { AdminBlock } from "../admin-block";

// En la raíz: el modal de edición se crea fuera del árbol de la pestaña.
@Injectable({ providedIn: "root" })
export class NewsAdminState {
    private readonly api = inject(ReleaseNotesApi);
    private readonly access = inject(AdminAccess);
    private readonly auth = inject(AuthService);
    private query: ManagedReleaseNotesQuery | null = null;
    private scope: string | null = this.auth.user()?.id ?? null;
    private readonly chosen = signal<ManagedReleaseNote | null>(null);

    readonly list = new AdminBlock<ManagedReleaseNotePage>((error) => {
        if (error instanceof ApiError && error.status === 403) {
            void this.access.handleForbidden();
        }
    });

    constructor() {
        effect(() => {
            const id = this.auth.user()?.id ?? null;
            untracked(() => {
                if (id !== this.scope) {
                    this.scope = id;
                    this.list.reset();
                    this.query = null;
                    this.chosen.set(null);
                }
            });
        });
    }

    // La API no tiene consulta por id: la fila que se va a editar se guarda al elegirla.
    select(note: ManagedReleaseNote | null): void {
        this.chosen.set(note);
    }

    selected(id: string): ManagedReleaseNote | null {
        const chosen = this.chosen();
        return chosen?.id === id ? chosen : null;
    }

    current(id: string): ManagedReleaseNote | null {
        return this.list.state().data?.data.find((row) => row.id === id) ?? this.selected(id);
    }

    load(query: ManagedReleaseNotesQuery): void {
        this.query = query;
        this.list.load(this.api.listManaged(query));
    }

    reload(): void {
        if (this.query !== null) {
            this.list.reload(this.api.listManaged(this.query));
        }
    }
}
