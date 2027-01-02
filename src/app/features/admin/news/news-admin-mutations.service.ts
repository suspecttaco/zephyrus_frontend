import { Injectable, inject, signal } from "@angular/core";
import { describeApiError } from "@app/core/api";
import type { ManagedReleaseNote } from "@app/core/release-notes/release-note-model";
import { ReleaseNotesApi } from "@app/core/release-notes/release-notes-api.service";
import { ConfirmDialogService, NOW, TIME_ZONE, ToastService, formatDate } from "@app/shared";
import type { Observable } from "rxjs";
import { AdminAccess } from "../admin-access.service";
import { SingleFlight } from "../admin-outcome";
import { ADMIN_TEXTS } from "../admin-texts";
import { NewsAdminState } from "./news-admin-state.service";

@Injectable({ providedIn: "root" })
export class NewsAdminMutations {
    private readonly api = inject(ReleaseNotesApi);
    private readonly state = inject(NewsAdminState);
    private readonly access = inject(AdminAccess);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toast = inject(ToastService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);
    private readonly flights = new SingleFlight();
    private readonly pending = signal<ReadonlySet<string>>(new Set());

    busy(id: string): boolean {
        return this.pending().has(id);
    }

    async publish(note: ManagedReleaseNote): Promise<void> {
        const texts = ADMIN_TEXTS.news;
        const message =
            note.firstPublishedAt !== null
                ? texts.publishAgain
                : note.announce
                  ? texts.publishAnnounced
                  : texts.publishSilent;
        await this.run(
            note,
            { title: texts.publishTitle, message, confirmLabel: texts.publish, icon: "campaign" },
            () => this.api.update(note.id, { status: "PUBLISHED" }),
            texts.published,
            texts.changedElsewhere,
        );
    }

    async withdraw(note: ManagedReleaseNote): Promise<void> {
        const texts = ADMIN_TEXTS.news;
        await this.run(
            note,
            {
                title: texts.withdrawTitle,
                message: texts.withdrawMessage,
                confirmLabel: texts.withdraw,
                icon: "visibility_off",
            },
            () => this.api.update(note.id, { status: "DRAFT" }),
            texts.withdrawn,
            texts.changedElsewhere,
        );
    }

    async remove(note: ManagedReleaseNote): Promise<void> {
        const texts = ADMIN_TEXTS.news;
        const date = formatDate(note.date, { now: this.now(), timeZone: this.timeZone }, "medium");
        await this.run(
            note,
            {
                title: texts.removeTitle,
                message: texts.removeMessage(date),
                confirmLabel: texts.remove,
                destructive: true,
            },
            () => this.api.remove(note.id),
            texts.removed,
            texts.removePublished,
        );
    }

    private async run(
        note: ManagedReleaseNote,
        question: Parameters<ConfirmDialogService["confirm"]>[0],
        send: () => Observable<unknown>,
        done: string,
        conflict: string,
    ): Promise<void> {
        if (this.busy(note.id) || !(await this.confirm.confirm(question)) || this.busy(note.id)) {
            return;
        }
        this.pending.update((ids) => new Set(ids).add(note.id));
        const outcome = await this.flights.run(`news:${note.id}`, send);
        this.pending.update((ids) => new Set([...ids].filter((id) => id !== note.id)));
        const texts = ADMIN_TEXTS.news;
        switch (outcome.kind) {
            case "ok":
                this.toast.show({ variant: "success", message: done });
                this.state.reload();
                break;
            case "forbidden":
                await this.access.handleForbidden();
                break;
            case "notFound":
                this.toast.show({ variant: "warning", message: texts.gone });
                this.state.reload();
                break;
            case "conflict":
                this.toast.show({ variant: "warning", message: conflict });
                this.state.reload();
                break;
            case "failed":
                this.toast.show({
                    variant: "error",
                    message: outcome.unknownResult ? texts.unknownResult : describeApiError(outcome.error),
                });
                if (outcome.unknownResult) {
                    this.state.reload();
                }
                break;
            case "limited":
            case "invalid":
                this.toast.show({ variant: "error", message: describeApiError(outcome.error) });
                break;
        }
    }
}
