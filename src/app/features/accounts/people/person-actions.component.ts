import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from "@angular/core";
import { describeApiError } from "@app/core/api";
import { AlertComponent, ButtonComponent, ConfirmDialogService, leavePane, ToastService } from "@app/shared";
import { firstValueFrom } from "rxjs";
import { PeopleApi } from "./people-api.service";
import {
    archiveAvailability,
    deleteAvailability,
    explainContactConflict,
    summaryEntry,
    type Contact,
    type ContactOperation,
    type SummaryContact,
} from "./people-model";
import { PeopleMutations, type PeopleFailure } from "./people-mutations.service";
import { PEOPLE_TEXTS } from "./people-texts";

export type PersonActed = "archived" | "restored" | "deleted" | "refresh";

type Busy = "archive" | "restore" | "delete";

@Component({
    selector: "zx-person-actions",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent],
    host: { class: "block" },
    template: `
        <div class="flex flex-col gap-gutter-sm">
            <div
                class="flex flex-col gap-gutter-sm sm:flex-row sm:flex-wrap"
                role="group"
                [attr.aria-label]="texts.cancel"
            >
                @if (contact().archived) {
                    <button
                        zxButton
                        type="button"
                        variant="secondary"
                        data-testid="restore-person"
                        [attr.aria-label]="restoreOnly() ? listTexts.restoreOf(contact().name) : null"
                        [loading]="busy() === 'restore'"
                        [loadingLabel]="texts.working"
                        [blocked]="busy() !== null && busy() !== 'restore'"
                        (click)="restore()"
                    >
                        {{ texts.restore }}
                    </button>
                } @else if (!restoreOnly()) {
                    <button
                        zxButton
                        type="button"
                        variant="secondary"
                        data-testid="archive-person"
                        [attr.aria-describedby]="blockedCount() > 0 ? reasonId : null"
                        [loading]="busy() === 'archive'"
                        [loadingLabel]="texts.working"
                        [blocked]="blockedCount() > 0 || (busy() !== null && busy() !== 'archive')"
                        (click)="archive()"
                    >
                        {{ texts.archive }}
                    </button>
                    @if (deletion() === "allowed") {
                        <button
                            zxButton
                            type="button"
                            variant="destructive"
                            data-testid="delete-person"
                            [loading]="busy() === 'delete'"
                            [loadingLabel]="texts.working"
                            [blocked]="busy() !== null && busy() !== 'delete'"
                            (click)="remove()"
                        >
                            {{ texts.delete }}
                        </button>
                    }
                }
            </div>
            @if (!restoreOnly() && !contact().archived) {
                @if (blockedCount() > 0) {
                    <p
                        class="m-0 font-label text-label-md text-on-surface-variant"
                        [id]="reasonId"
                        data-testid="archive-reason"
                    >
                        {{ texts.archiveBlocked(blockedCount()) }}
                    </p>
                }
                @if (deletion() === "history") {
                    <p class="m-0 font-label text-label-md text-on-surface-variant" data-testid="delete-reason">
                        {{ texts.history }}
                    </p>
                }
            }
            <div class="grid empty:hidden" aria-live="polite">
                @if (notice(); as text) {
                    <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                        <div class="min-h-0">
                            <zx-alert variant="error" data-testid="person-notice">{{ text }}</zx-alert>
                        </div>
                    </div>
                }
            </div>
        </div>
    `,
})
export class PersonActionsComponent {
    private readonly mutations = inject(PeopleMutations);
    private readonly api = inject(PeopleApi);
    private readonly confirm = inject(ConfirmDialogService);
    private readonly toasts = inject(ToastService);

    readonly contact = input.required<Contact>();
    readonly entry = input<SummaryContact | null>(null);
    readonly totalDebts = input<number | null>(null);
    readonly restoreOnly = input(false);
    readonly acted = output<PersonActed>();

    protected readonly texts = PEOPLE_TEXTS.actions;
    protected readonly listTexts = PEOPLE_TEXTS.list;
    protected readonly reasonId = "person-archive-reason";
    protected readonly busy = signal<Busy | null>(null);
    protected readonly notice = signal<string | null>(null);
    protected readonly blockedCount = computed(() => {
        const availability = archiveAvailability(this.entry());
        return availability.allowed ? 0 : availability.openDebts;
    });
    protected readonly deletion = computed(() => deleteAvailability(this.totalDebts()));

    protected leaveBackward(event: Parameters<typeof leavePane>[0]): void {
        leavePane(event, "backward");
    }

    protected async archive(): Promise<void> {
        const contact = this.contact();
        if (this.busy() !== null) {
            return;
        }
        this.busy.set("archive");
        try {
            const ok = await this.confirm.confirm({
                title: this.texts.archiveTitle(contact.name),
                message: this.texts.archiveMessage,
                confirmLabel: this.texts.archive,
                cancelLabel: this.texts.cancel,
            });
            if (!ok) {
                return;
            }
            this.notice.set(null);
            const outcome = await this.mutations.archive(contact.id);
            if (outcome.kind === "done") {
                this.toasts.show({ variant: "success", message: this.texts.archived(contact.name) });
                this.acted.emit("archived");
                return;
            }
            await this.fail(outcome, "archive");
        } finally {
            this.busy.set(null);
        }
    }

    protected async restore(): Promise<void> {
        const contact = this.contact();
        if (this.busy() !== null) {
            return;
        }
        this.busy.set("restore");
        try {
            this.notice.set(null);
            const outcome = await this.mutations.restore(contact.id);
            if (outcome.kind === "done") {
                this.toasts.show({ variant: "success", message: this.texts.restored(contact.name) });
                this.acted.emit("restored");
                return;
            }
            await this.fail(outcome, "restore");
        } finally {
            this.busy.set(null);
        }
    }

    protected async remove(): Promise<void> {
        const contact = this.contact();
        if (this.busy() !== null) {
            return;
        }
        this.busy.set("delete");
        try {
            const ok = await this.confirm.confirm({
                title: this.texts.deleteTitle(contact.name),
                message: this.texts.deleteMessage,
                confirmLabel: this.texts.delete,
                cancelLabel: this.texts.cancel,
                destructive: true,
            });
            if (!ok) {
                return;
            }
            this.notice.set(null);
            const outcome = await this.mutations.remove(contact.id);
            if (outcome.kind === "done") {
                this.toasts.show({ variant: "success", message: this.texts.deleted });
                this.acted.emit("deleted");
                return;
            }
            await this.fail(outcome, "delete");
        } finally {
            this.busy.set(null);
        }
    }

    private async fail(outcome: PeopleFailure, operation: ContactOperation): Promise<void> {
        switch (outcome.kind) {
            case "forbidden":
                this.notice.set(PEOPLE_TEXTS.forbidden);
                return;
            case "gone":
                this.toasts.show({ variant: "error", message: this.texts.gone });
                this.acted.emit(operation === "delete" ? "deleted" : "refresh");
                return;
            case "conflict":
                await this.explain(operation);
                return;
            case "invalid":
            case "throttled":
                this.notice.set(describeApiError(outcome.error));
                return;
            case "unknown":
                this.notice.set(describeApiError(outcome.error));
                return;
            default:
                this.notice.set(PEOPLE_TEXTS.person.reviewData);
        }
    }

    // El 409 no trae causa: se recarga el resumen y se deduce por eliminación.
    private async explain(operation: ContactOperation): Promise<void> {
        const contactId = this.contact().id;
        let entry = this.entry();
        if (operation === "archive") {
            const fresh = await firstValueFrom(this.api.summary()).catch(() => null);
            entry = fresh === null ? entry : summaryEntry(fresh, contactId);
        }
        const conflict = explainContactConflict(operation, entry);
        switch (conflict.kind) {
            case "open_debts":
                this.notice.set(this.texts.archiveConflictOpen(conflict.count));
                break;
            case "already_archived":
                this.notice.set(this.texts.alreadyArchived);
                break;
            case "restore":
                this.notice.set(this.texts.restoreConflict);
                break;
            case "history":
                this.notice.set(this.texts.deleteConflict);
                break;
            default:
                this.notice.set(PEOPLE_TEXTS.person.conflictEdit);
        }
        this.acted.emit("refresh");
    }
}
