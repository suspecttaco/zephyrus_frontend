import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { RouterLink, type Params } from "@angular/router";
import { describeApiError } from "@app/core/api";
import { NOW, type BlockState } from "@app/shared";
import { DASHBOARD_PANEL_TEXTS } from "./dashboard-texts";
import {
    activityLine,
    investmentsLine,
    listsLine,
    loansLine,
    type ActivitySummary,
    type InvestmentsSummary,
    type ListsSummary,
    type LoansSummary,
} from "./household-dashboard-model";

export type ToolSource = "lists" | "loans" | "investments" | "activity";

interface Tool {
    source: ToolSource;
    path: string;
    query: Params | null;
    icon: string;
    circle: string;
    title: string;
    mono: boolean;
    line: string | null;
    error: string | null;
}

const CARD =
    "zx-item-in flex min-w-0 flex-col justify-between gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-lg";
const LINK_CARD = `group ${CARD} transition duration-state-change hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`;

@Component({
    selector: "zx-dashboard-tools",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 lg:grid-cols-4"
            [attr.aria-label]="texts.toolsLabel"
        >
            @for (tool of tools(); track tool.source; let index = $index) {
                @if (tool.error === null) {
                    <a
                        [class]="linkCard"
                        [routerLink]="tool.path"
                        [queryParams]="tool.query"
                        [style.--zx-index]="index + 8"
                        [attr.data-testid]="'tool-' + tool.source"
                    >
                        <div class="flex items-center justify-between gap-gutter-sm">
                            <span
                                class="flex h-10 w-10 items-center justify-center rounded-full"
                                [class]="tool.circle"
                                aria-hidden="true"
                            >
                                <span class="material-symbols-outlined text-[20px]">{{ tool.icon }}</span>
                            </span>
                            <span
                                class="material-symbols-outlined text-[18px] text-on-surface-variant transition duration-state-change group-hover:text-primary"
                                aria-hidden="true"
                                >arrow_forward</span
                            >
                        </div>
                        <div class="min-w-0">
                            <h3 class="font-title text-title-lg text-on-surface [overflow-wrap:anywhere]">
                                {{ tool.title }}
                            </h3>
                            @if (tool.line !== null) {
                                <p
                                    class="zx-content-in text-body-md text-on-surface-variant tabular-nums [overflow-wrap:anywhere]"
                                    [class]="tool.mono ? 'font-mono' : 'font-body'"
                                    data-testid="tool-line"
                                >
                                    {{ tool.line }}
                                </p>
                            } @else {
                                <div class="py-0.5" role="status" aria-busy="true">
                                    <span class="sr-only">{{ texts.loading }}</span>
                                    <div
                                        class="zx-skeleton-block h-4 w-2/3 rounded-sm bg-surface-container"
                                        aria-hidden="true"
                                    ></div>
                                </div>
                            }
                        </div>
                    </a>
                } @else {
                    <article [class]="card" [style.--zx-index]="index + 8" [attr.data-testid]="'tool-' + tool.source">
                        <h3 class="font-title text-title-lg text-on-surface">
                            <a
                                class="inline-flex min-h-11 items-center gap-gutter-xs hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                [routerLink]="tool.path"
                                [queryParams]="tool.query"
                            >
                                <span>{{ tool.title }}</span>
                                <span class="material-symbols-outlined text-[18px]" aria-hidden="true"
                                    >arrow_forward</span
                                >
                            </a>
                        </h3>
                        <div class="zx-content-in flex flex-col items-start gap-gutter-xs" role="alert">
                            <p class="font-body text-body-md text-on-surface-variant">{{ tool.error }}</p>
                            <button
                                type="button"
                                class="min-h-11 rounded-full font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                (click)="retry.emit(tool.source)"
                            >
                                {{ texts.retry }}
                            </button>
                        </div>
                    </article>
                }
            }
        </section>
    `,
})
export class DashboardToolsComponent {
    private readonly now = inject(NOW);

    readonly groupId = input.required<string>();
    readonly lists = input.required<BlockState<ListsSummary>>();
    readonly loans = input.required<BlockState<LoansSummary>>();
    readonly investments = input.required<BlockState<InvestmentsSummary>>();
    readonly activity = input.required<BlockState<ActivitySummary>>();
    readonly retry = output<ToolSource>();

    protected readonly texts = DASHBOARD_PANEL_TEXTS;
    protected readonly card = CARD;
    protected readonly linkCard = LINK_CARD;

    protected readonly tools = computed<Tool[]>(() => {
        const household = { hogar: this.groupId() };
        const investments = this.investments();
        return [
            {
                source: "lists",
                path: "/listas",
                query: null,
                icon: "checklist",
                circle: "bg-primary-container text-on-primary-container",
                title: DASHBOARD_PANEL_TEXTS.lists,
                mono: false,
                ...this.view(this.lists(), listsLine),
            },
            {
                source: "loans",
                path: "/prestamos",
                query: household,
                icon: "handshake",
                circle: "bg-secondary-container text-on-secondary-container",
                title: DASHBOARD_PANEL_TEXTS.loans,
                mono: true,
                ...this.view(this.loans(), loansLine),
            },
            {
                source: "investments",
                path: "/inversiones",
                query: household,
                icon: "savings",
                circle: "bg-primary-container text-on-primary-container",
                title: investments.data?.name ?? DASHBOARD_PANEL_TEXTS.investments,
                mono: true,
                ...this.view(investments, investmentsLine),
            },
            {
                source: "activity",
                path: "/actividad",
                query: null,
                icon: "history",
                circle: "bg-surface-container text-on-surface",
                title: DASHBOARD_PANEL_TEXTS.activity,
                mono: false,
                ...this.view(this.activity(), (data) => activityLine(data, this.now())),
            },
        ];
    });

    private view<T>(state: BlockState<T>, line: (data: T) => string): Pick<Tool, "line" | "error"> {
        return {
            line: state.status === "ready" && state.data !== null ? line(state.data) : null,
            error: state.status === "error" ? describeApiError(state.error) : null,
        };
    }
}
