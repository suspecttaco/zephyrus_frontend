import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import type { ApiError } from "@app/core/api";
import { ActiveGroup } from "@app/core/groups";
import { AlertComponent, ButtonComponent, ToastService } from "@app/shared";
import { ExportActions, saveFile, type ExportOutcome } from "./export-actions.service";
import type { ExportFormat } from "./reports-model";
import { reportErrorText } from "./reports-presenters";
import { REPORTS_TEXTS } from "./reports-texts";
import type { PeriodQuery } from "./reports-time";

const FORMATS: readonly { value: ExportFormat; icon: string }[] = [
    { value: "excel", icon: "table_view" },
    { value: "csv", icon: "csv" },
    { value: "pdf", icon: "picture_as_pdf" },
];

@Component({
    selector: "zx-export-actions",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent],
    host: { class: "flex flex-col gap-gutter-sm" },
    template: `
        <div role="group" class="flex flex-wrap gap-gutter-sm" [attr.aria-label]="texts.group">
            @for (format of formats; track format.value) {
                <button
                    zxButton
                    type="button"
                    variant="secondary"
                    [attr.data-testid]="'export-' + format.value"
                    [loading]="running().has(format.value)"
                    [loadingLabel]="texts.preparing"
                    [blocked]="groupId() === null"
                    (click)="run(format.value)"
                >
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">{{ format.icon }}</span>
                    {{ labels[format.value] }}
                </button>
            }
        </div>
        <p class="m-0 text-body-md text-on-surface-variant" data-testid="export-note">
            {{ groupId() === null ? texts.noHouse : texts.contentNote }}
        </p>
        @if (periodLabel(); as label) {
            @if (groupId() !== null) {
                <p class="m-0 text-body-md text-on-surface-variant" data-testid="export-period">
                    {{ texts.period(label) }}
                </p>
            }
        }
        <div class="grid empty:hidden" aria-live="polite">
            @if (failure(); as message) {
                <div class="zx-pane zx-pane-in-forward">
                    <div class="flex min-h-0 flex-col gap-gutter-sm">
                        <zx-alert variant="error" data-testid="export-error">{{ message }}</zx-alert>
                        @if (lastFormat(); as format) {
                            <button
                                zxButton
                                type="button"
                                variant="secondary"
                                class="w-fit"
                                data-testid="export-retry"
                                (click)="run(format)"
                            >
                                {{ reports.retry }}
                            </button>
                        }
                    </div>
                </div>
            }
        </div>
    `,
})
export class ExportActionsComponent {
    private readonly actions = inject(ExportActions);
    private readonly active = inject(ActiveGroup);
    private readonly toasts = inject(ToastService);

    readonly groupId = input.required<string | null>();
    readonly period = input.required<PeriodQuery>();
    readonly periodLabel = input<string | null>(null);

    protected readonly texts = REPORTS_TEXTS.export;
    protected readonly reports = REPORTS_TEXTS;
    protected readonly formats = FORMATS;
    protected readonly labels = {
        excel: REPORTS_TEXTS.export.excel,
        csv: REPORTS_TEXTS.export.csv,
        pdf: REPORTS_TEXTS.export.pdf,
    };
    protected readonly running = signal<ReadonlySet<ExportFormat>>(new Set());
    protected readonly failure = signal<string | null>(null);
    protected readonly lastFormat = signal<ExportFormat | null>(null);
    protected readonly anyRunning = computed(() => this.running().size > 0);

    // El hogar y el periodo se fijan al pulsar: un cambio a mitad de vuelo no toca la descarga en curso.
    protected async run(format: ExportFormat): Promise<void> {
        const groupId = this.groupId();
        if (groupId === null || this.running().has(format)) {
            return;
        }
        this.running.update((set) => new Set(set).add(format));
        this.failure.set(null);
        this.lastFormat.set(format);
        try {
            this.handle(await this.actions.run(format, groupId, this.period()), groupId);
        } finally {
            this.running.update((set) => {
                const next = new Set(set);
                next.delete(format);
                return next;
            });
        }
    }

    private handle(outcome: ExportOutcome, groupId: string): void {
        switch (outcome.kind) {
            case "ok":
                saveFile(outcome.value);
                this.lastFormat.set(null);
                this.toasts.show({ variant: "success", message: this.texts.done });
                return;
            case "forbidden":
                this.active.drop(groupId);
                this.failure.set(REPORTS_TEXTS.errors.access);
                return;
            case "unprocessable":
            case "unavailable":
            case "validation":
                this.failure.set(this.messageOf(outcome.error));
                return;
            case "timeout":
                this.failure.set(REPORTS_TEXTS.errors.timeout);
                return;
            case "invalid":
                this.failure.set(this.texts.failed);
                return;
            default:
                this.failure.set(REPORTS_TEXTS.errors.generic);
        }
    }

    private messageOf(error: ApiError): string {
        return reportErrorText(error)?.message ?? REPORTS_TEXTS.errors.generic;
    }
}
