import { Injectable, effect, inject, untracked } from "@angular/core";
import { ApiError } from "@app/core/api";
import { AuthService } from "@app/core/auth";
import { FeedbackApi, type Feedback, type FeedbackPage, type FeedbackQuery } from "@app/core/feedback";
import { AdminAccess } from "../admin-access.service";
import { AdminBlock } from "../admin-block";

@Injectable()
export class FeedbackState {
    private readonly api = inject(FeedbackApi);
    private readonly access = inject(AdminAccess);
    private readonly auth = inject(AuthService);
    private query: FeedbackQuery | null = null;
    private scope: string | null = this.auth.user()?.id ?? null;

    readonly list = new AdminBlock<FeedbackPage>((error) => {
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
                }
            });
        });
    }

    load(query: FeedbackQuery): void {
        this.query = query;
        this.list.load(this.api.list(query));
    }

    reload(): void {
        if (this.query !== null) {
            this.list.reload(this.api.list(this.query));
        }
    }

    apply(updated: Feedback): void {
        const filter = this.query?.estado;
        const leaves = filter !== undefined && updated.status !== filter;
        this.list.update((page) => ({
            ...page,
            data: leaves
                ? page.data.filter((row) => row.id !== updated.id)
                : page.data.map((row) => (row.id === updated.id ? updated : row)),
        }));
        if (leaves) {
            this.reload();
        }
    }
}
