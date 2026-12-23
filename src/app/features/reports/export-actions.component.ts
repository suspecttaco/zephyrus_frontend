import { ChangeDetectionStrategy, Component, inject, input, signal } from "@angular/core";
import type { ApiError } from "@app/core/api";
import { ActiveGroup } from "@app/core/groups";
import { AlertComponent, ButtonComponent, ToastService } from "@app/shared";
import { ExportActions, saveFile, type ExportOutcome } from "./export-actions.service";
import type { ExportFormat } from "./reports-model";
import { reportErrorText } from "./reports-presenters";
import { REPORTS_TEXTS } from "./reports-texts";
import type { PeriodQuery } from "./reports-time";

const FORMAT_BUTTON =
    "inline-flex min-h-11 items-center justify-center gap-gutter-xs rounded border border-outline-variant bg-surface px-gutter-md " +
    "font-label text-label-md text-on-surface transition duration-state-change hover:bg-surface-container md:min-h-9 " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 " +
    "aria-disabled:cursor-not-allowed aria-disabled:bg-surface-container aria-disabled:text-on-surface-variant";

const FORMATS: readonly { value: ExportFormat; icon: string }[] = [
    { value: "excel", icon: "table_view" },
    { value: "csv", icon: "csv" },
    { value: "pdf", icon: "picture_as_pdf" },
];

@Component({
    selector: "zx-export-actions",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AlertComponent, ButtonComponent],
    host: { class: "flex flex-col gap-gutter-xs" },
    template: `
        <div role="group" class="flex flex-wrap items-center gap-gutter-xs" [attr.aria-label]="texts.group">
            @for (format of formats; track format.value) {
                <button
                    type="button"
                    [class]="formatClasses"
                    [attr.data-testid]="'export-' + format.value"
                    [attr.aria-busy]="running().has(format.value) ? 'true' : null"
                    [attr.aria-disabled]="running().has(format.value) || groupId() === null ? 'true' : null"
                    (click)="run(format.value)"
                >
                    @if (running().has(format.value)) {
                        <span
                            class="material-symbols-outlined animate-spin text-[16px] motion-reduce:animate-none"
                            aria-hidden="true"
                            >progress_activity</span
                        >
                        <span>{{ texts.preparing }}</span>
                    } @else {
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">{{ format.icon }}</span>
                        <span>{{ labels[format.value] }}</span>
                    }
                </button>
            }
        </div>
        <span class="font-label text-label-sm text-on-surface-variant">
            <span data-testid="export-note">{{ groupId() === null ? texts.noHouse : texts.contentNote }}</span>
            @if (periodLabel(); as label) {
                @if (groupId() !== null) {
                    &ngsp;<span data-testid="export-period">{{ texts.period(label) }}</span>
                }
            }
        </span>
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
    protected readonly formatClasses = FORMAT_BUTTON;
    protected readonly labels = {
        excel: REPORTS_TEXTS.export.excel,
        csv: REPORTS_TEXTS.export.csv,
        pdf: REPORTS_TEXTS.export.pdf,
    };
    protected readonly running = signal<ReadonlySet<ExportFormat>>(new Set());
    protected readonly failure = signal<string | null>(null);
    protected readonly lastFormat = signal<ExportFormat | null>(null);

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
