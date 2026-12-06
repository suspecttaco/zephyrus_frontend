import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { SHARED_TEXTS } from "../texts";

const BUTTON =
    "min-h-11 inline-flex items-center justify-center gap-gutter-xs rounded border border-outline-variant bg-surface px-gutter-md " +
    "font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container-low " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 " +
    "aria-disabled:cursor-not-allowed aria-disabled:bg-surface-container aria-disabled:text-on-surface-variant aria-disabled:active:scale-100";

@Component({
    selector: "zx-pagination",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <nav class="flex items-center justify-between gap-gutter-md" [attr.aria-label]="label()">
            <button
                type="button"
                [class]="buttonClasses"
                [attr.aria-disabled]="atStart() || busy() ? 'true' : null"
                (click)="go(page() - 1, atStart())"
            >
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">chevron_left</span>
                {{ texts.previousPage }}
            </button>
            <p class="font-label text-label-md text-on-surface-variant" aria-live="polite">
                {{ texts.pageOf(page(), totalPages()) }}
            </p>
            <button
                type="button"
                [class]="buttonClasses"
                [attr.aria-disabled]="atEnd() || busy() ? 'true' : null"
                (click)="go(page() + 1, atEnd())"
            >
                {{ texts.nextPage }}
                <span class="material-symbols-outlined text-title-md" aria-hidden="true">chevron_right</span>
            </button>
        </nav>
    `,
})
export class PaginationComponent {
    readonly page = input.required<number>();
    readonly totalPages = input.required<number>();
    readonly busy = input(false);
    readonly label = input<string>(SHARED_TEXTS.pagination);
    readonly pageChange = output<number>();

    protected readonly texts = SHARED_TEXTS;
    protected readonly buttonClasses = BUTTON;

    protected atStart(): boolean {
        return this.page() <= 1;
    }

    protected atEnd(): boolean {
        return this.page() >= this.totalPages();
    }

    protected go(target: number, edge: boolean): void {
        if (!edge && !this.busy()) {
            this.pageChange.emit(target);
        }
    }
}
