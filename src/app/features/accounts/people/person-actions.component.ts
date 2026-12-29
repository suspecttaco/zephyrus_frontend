import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from "@angular/core";
import { describeApiError } from "@app/core/api";
import { AlertComponent, ConfirmDialogService, leavePane, ToastService } from "@app/shared";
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

export const ARCHIVE_REASON_ID = "person-archive-reason";

const PILL =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full px-gutter-md font-label text-label-lg transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-60 active:scale-[0.98] motion-reduce:active:scale-100 aria-disabled:active:scale-100";
const OUTLINE = `${PILL} border border-outline-variant bg-surface text-on-surface hover:bg-surface-container`;
const BLOCKED = `${PILL} cursor-not-allowed border border-outline-variant bg-surface-container text-on-surface-variant opacity-60`;
const DESTRUCTIVE = `${PILL} bg-error-container text-on-error-container hover:opacity-90`;
const LINK =
    "inline-flex min-h-11 items-center rounded font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-disabled:opacity-60 md:min-h-0";

@Component({
    selector: "zx-person-actions",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent],
    // Los botones son hijos de la fila de acciones de la cabecera; el aviso ocupa su propia línea.
    host: { class: "contents" },
    template: `
        @if (restoreOnly()) {
            <button
                type="button"
                [class]="linkClasses"
                data-testid="restore-person"
                [attr.aria-label]="listTexts.restoreOf(contact().name)"
                [attr.aria-disabled]="busy() !== null ? 'true' : null"
                (click)="busy() === null && restore()"
            >
                {{ texts.restore }}
            </button>
        } @else {
            @if (contact().archived) {
                <button
                    type="button"
                    [class]="outlineClasses"
                    data-testid="restore-person"
                    [attr.aria-busy]="busy() === 'restore' ? 'true' : null"
                    [attr.aria-disabled]="busy() !== null ? 'true' : null"
                    (click)="busy() === null && restore()"
                >
                    @if (busy() === "restore") {
                        <span
                            class="material-symbols-outlined animate-spin text-title-md motion-reduce:animate-none"
                            aria-hidden="true"
                            >progress_activity</span
                        >
                        <span>{{ texts.working }}</span>
                    } @else {
                        {{ texts.restore }}
                    }
                </button>
            } @else {
                <button
                    type="button"
                    [class]="blockedCount() > 0 ? blockedClasses : outlineClasses"
                    data-testid="archive-person"
                    [attr.aria-describedby]="blockedCount() > 0 ? reasonId : null"
                    [attr.aria-busy]="busy() === 'archive' ? 'true' : null"
                    [attr.aria-disabled]="blockedCount() > 0 || busy() !== null ? 'true' : null"
                    (click)="blockedCount() === 0 && busy() === null && archive()"
                >
                    @if (busy() === "archive") {
                        <span
                            class="material-symbols-outlined animate-spin text-title-md motion-reduce:animate-none"
                            aria-hidden="true"
                            >progress_activity</span
                        >
                        <span>{{ texts.working }}</span>
                    } @else {
                        {{ texts.archive }}
                    }
                </button>
                @if (deletion() === "allowed") {
                    <button
                        type="button"
                        [class]="destructiveClasses"
                        data-testid="delete-person"
                        [attr.aria-busy]="busy() === 'delete' ? 'true' : null"
                        [attr.aria-disabled]="busy() !== null ? 'true' : null"
                        (click)="busy() === null && remove()"
                    >
                        @if (busy() === "delete") {
                            <span
                                class="material-symbols-outlined animate-spin text-title-md motion-reduce:animate-none"
                                aria-hidden="true"
                                >progress_activity</span
                            >
                            <span>{{ texts.working }}</span>
                        } @else {
                            {{ texts.delete }}
                        }
                    </button>
                }
            }
        }
        <div class="grid basis-full empty:hidden" aria-live="polite">
            @if (notice(); as text) {
                <div class="zx-pane zx-pane-in-forward" (animate.leave)="leaveBackward($event)">
                    <div class="min-h-0">
                        <zx-alert variant="error" data-testid="person-notice">{{ text }}</zx-alert>
                    </div>
                </div>
            }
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
    protected readonly reasonId = ARCHIVE_REASON_ID;
    protected readonly outlineClasses = OUTLINE;
    protected readonly blockedClasses = BLOCKED;
    protected readonly destructiveClasses = DESTRUCTIVE;
    protected readonly linkClasses = LINK;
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
            case "limited":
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
