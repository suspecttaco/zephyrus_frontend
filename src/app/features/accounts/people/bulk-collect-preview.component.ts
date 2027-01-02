import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import { formatMoney } from "@app/shared";
import { PEOPLE_TEXTS } from "./people-texts";

export interface PreviewRow {
    debtId: string;
    concept: string;
    accountName: string | null;
    overdue: boolean;
    amountInCents: number;
    balanceInCents: number;
}

const VISIBLE_ROWS = 5;
const MAX_STAGGER = 8;

@Component({
    selector: "zx-bulk-collect-preview",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [NgTemplateOutlet],
    host: {
        class: "flex flex-col gap-gutter-xs",
        role: "group",
        "aria-labelledby": "bulk-preview-title",
    },
    template: `
        <h3 id="bulk-preview-title" class="m-0 font-label text-label-md font-normal text-on-surface">
            {{ texts.previewTitle }}
        </h3>
        <p class="m-0 text-body-md text-on-surface-variant" data-testid="preview-summary">{{ summary() }}</p>
        <ul class="m-0 flex list-none flex-col p-0" data-testid="preview-rows">
            @for (row of first(); track row.debtId) {
                <li class="zx-item-in border-t border-outline-variant py-gutter-sm" [style.--zx-index]="$index">
                    <ng-container [ngTemplateOutlet]="line" [ngTemplateOutletContext]="{ $implicit: row }" />
                </li>
            }
        </ul>
        @if (expanded() && rest().length > 0) {
            <div class="zx-reveal">
                <ul class="m-0 flex list-none flex-col p-0" data-testid="preview-rest">
                    @for (row of rest(); track row.debtId) {
                        <li
                            class="zx-item-in border-t border-outline-variant py-gutter-sm"
                            [style.--zx-index]="stagger($index)"
                        >
                            <ng-container [ngTemplateOutlet]="line" [ngTemplateOutletContext]="{ $implicit: row }" />
                        </li>
                    }
                </ul>
            </div>
        }
        @if (rest().length > 0) {
            <button
                type="button"
                class="inline-flex min-h-11 w-fit items-center rounded px-gutter-sm font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                data-testid="preview-toggle"
                [attr.aria-expanded]="expanded()"
                (click)="expanded.set(!expanded())"
            >
                {{ expanded() ? texts.seeLess : texts.seeAll(rows().length) }}
            </button>
        }
        <ng-template #line let-row>
            <div class="flex flex-wrap items-start justify-between gap-x-gutter-md gap-y-1">
                <div class="flex min-w-[8rem] flex-1 flex-col">
                    <span class="text-body-md text-on-surface [overflow-wrap:anywhere]">{{ row.concept }}</span>
                    @if (row.accountName !== null) {
                        <span
                            class="font-label text-label-sm text-on-surface-variant [overflow-wrap:anywhere]"
                            data-testid="preview-account"
                            >{{ row.accountName }}</span
                        >
                    }
                    @if (row.overdue) {
                        <span
                            class="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-error-container px-gutter-sm py-0.5 font-label text-label-sm text-on-error-container"
                            data-testid="preview-overdue"
                            ><span class="material-symbols-outlined text-[14px]" aria-hidden="true">event_busy</span
                            ><span>{{ texts.overdue }}</span></span
                        >
                    }
                </div>
                <div class="ml-auto flex flex-col items-end">
                    <span class="font-mono text-body-md tabular-nums text-on-surface">{{
                        texts.allocated(money(row.amountInCents), money(row.balanceInCents))
                    }}</span>
                    <span class="font-label text-label-sm tabular-nums text-on-surface-variant">{{ after(row) }}</span>
                </div>
            </div>
        </ng-template>
    `,
})
export class BulkCollectPreviewComponent {
    readonly rows = input.required<readonly PreviewRow[]>();
    readonly scope = input("");

    protected readonly texts = PEOPLE_TEXTS.bulk;
    protected readonly expanded = linkedSignal({ source: this.scope, computation: () => false });
    protected readonly first = computed(() => this.rows().slice(0, VISIBLE_ROWS));
    protected readonly rest = computed(() => this.rows().slice(VISIBLE_ROWS));
    protected readonly summary = computed(() =>
        this.texts.previewSummary(
            this.rows().length,
            this.rows().filter((row) => row.amountInCents === row.balanceInCents).length,
        ),
    );

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected after(row: PreviewRow): string {
        const left = row.balanceInCents - row.amountInCents;
        return left === 0 ? this.texts.settles : this.texts.remains(formatMoney(left));
    }
}
