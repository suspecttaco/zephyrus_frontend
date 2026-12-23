import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { pagerItems } from "./movements-pager";

const PAGER_TEXTS = {
    pagerLabel: "Paginación de movimientos",
    pagerPrevious: "Anterior",
    pagerNext: "Siguiente",
    pagerPage: (page: number) => `Página ${String(page)}`,
    pagerStatus: (page: number, total: number) => `Página ${String(page)} de ${String(total)}`,
};

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const NAV = `inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-md text-on-surface transition-colors duration-state-change hover:bg-surface-container disabled:opacity-60 disabled:hover:bg-surface md:min-h-10 ${FOCUS}`;
const PAGE = `inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-gutter-sm font-label text-label-lg tabular-nums transition-colors duration-state-change md:min-h-10 md:min-w-10 ${FOCUS}`;

@Component({
    selector: "zx-movements-pager",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <nav class="flex items-center gap-gutter-xs" [attr.aria-label]="label() ?? texts.pagerLabel">
            <button
                type="button"
                [class]="nav"
                [disabled]="busy() || page() <= 1"
                data-testid="pager-prev"
                (click)="pageChange.emit(page() - 1)"
            >
                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_left</span>
                <span class="max-md:sr-only">{{ texts.pagerPrevious }}</span>
            </button>
            <span
                class="px-gutter-sm font-label text-label-md text-on-surface-variant tabular-nums md:hidden"
                data-testid="pager-status"
                >{{ texts.pagerStatus(page(), totalPages()) }}</span
            >
            <ol class="m-0 hidden list-none items-center gap-gutter-xs p-0 md:flex">
                @for (item of items(); track $index) {
                    <li>
                        @if (item === "gap-start" || item === "gap-end") {
                            <span
                                class="px-gutter-xs font-label text-label-md text-on-surface-variant"
                                aria-hidden="true"
                                >…</span
                            >
                        } @else {
                            <button
                                type="button"
                                [class]="pageClasses(item)"
                                [disabled]="busy()"
                                [attr.aria-current]="item === page() ? 'page' : null"
                                [attr.aria-label]="texts.pagerPage(item)"
                                data-testid="pager-page"
                                (click)="select(item)"
                            >
                                {{ item }}
                            </button>
                        }
                    </li>
                }
            </ol>
            <button
                type="button"
                [class]="nav"
                [disabled]="busy() || page() >= totalPages()"
                data-testid="pager-next"
                (click)="pageChange.emit(page() + 1)"
            >
                <span class="max-md:sr-only">{{ texts.pagerNext }}</span>
                <span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_right</span>
            </button>
        </nav>
    `,
})
export class MovementsPagerComponent {
    readonly page = input.required<number>();
    readonly totalPages = input.required<number>();
    readonly busy = input(false);
    readonly label = input<string>();
    readonly pageChange = output<number>();

    protected readonly texts = PAGER_TEXTS;
    protected readonly nav = NAV;
    protected readonly items = computed(() => pagerItems(this.page(), this.totalPages()));

    protected pageClasses(item: number): string {
        return item === this.page()
            ? `${PAGE} bg-primary text-on-primary`
            : `${PAGE} border border-outline-variant bg-surface text-on-surface hover:bg-surface-container`;
    }

    protected select(item: number): void {
        if (item !== this.page()) {
            this.pageChange.emit(item);
        }
    }
}
