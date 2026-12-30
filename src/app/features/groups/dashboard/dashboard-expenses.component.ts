import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { MemberDirectory } from "@app/core/groups";
import { ErrorStateComponent, NOW, SkeletonComponent, TIME_ZONE, type BlockState } from "@app/shared";
import { DASHBOARD_PANEL_TEXTS } from "./dashboard-texts";
import { expenseView, monthName, type ExpensePage } from "./household-dashboard-model";

@Component({
    selector: "zx-dashboard-expenses",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ErrorStateComponent, RouterLink, SkeletonComponent],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="zx-item-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            style="--zx-index: 5"
            aria-labelledby="dashboard-expenses"
            data-testid="dashboard-expenses"
        >
            <div class="flex items-center justify-between gap-gutter-sm">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h2 id="dashboard-expenses" class="font-headline text-headline-md text-on-surface">
                        {{ texts.expensesTitle }}
                    </h2>
                    <p class="font-body text-body-md text-on-surface-variant [overflow-wrap:anywhere]">
                        {{ texts.expensesSubtitle(household()) }}
                    </p>
                </div>
                <a
                    class="inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-full px-gutter-sm font-label text-label-md text-primary transition duration-state-change hover:bg-primary-container/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-10"
                    routerLink="/gastos-grupo"
                    [queryParams]="{ mes: month() }"
                    data-testid="view-expenses"
                >
                    <span>{{ texts.viewAll }}</span>
                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
                </a>
            </div>
            @if (state().status === "error") {
                <zx-error-state [compact]="true" [error]="state().error" (retry)="retry.emit()" />
            } @else if (rows(); as list) {
                @if (list.length === 0) {
                    <p
                        class="zx-content-in font-body text-body-md text-on-surface-variant"
                        data-testid="expenses-empty"
                    >
                        {{ texts.noExpenses(monthLabel()) }}
                    </p>
                } @else {
                    <ul class="m-0 list-none divide-y divide-outline-variant p-0">
                        @for (row of list; track row.id; let index = $index) {
                            <li
                                class="zx-item-in py-gutter-md first:pt-gutter-xs last:pb-gutter-xs"
                                [style.--zx-index]="index"
                            >
                                <a
                                    class="flex items-center justify-between gap-gutter-md rounded-sm transition duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    [routerLink]="['/gastos-grupo', row.id]"
                                >
                                    <span class="flex min-w-0 items-center gap-gutter-sm">
                                        <span
                                            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container text-on-surface"
                                            aria-hidden="true"
                                        >
                                            <span class="material-symbols-outlined text-[18px]">{{ row.icon }}</span>
                                        </span>
                                        <span class="flex min-w-0 flex-col">
                                            <span
                                                class="truncate font-title text-title-md text-on-surface"
                                                [title]="row.title"
                                                >{{ row.title }}</span
                                            >
                                            <span
                                                class="truncate font-body text-body-md text-on-surface-variant"
                                                data-testid="expense-meta"
                                                >{{ row.meta }}</span
                                            >
                                        </span>
                                    </span>
                                    <span class="flex shrink-0 flex-col items-end">
                                        <span class="font-mono text-mono-md text-on-surface tabular-nums">{{
                                            row.amount
                                        }}</span>
                                        <span
                                            class="font-label text-label-sm tabular-nums"
                                            [class]="
                                                row.share.tone === 'credit' ? 'text-success' : 'text-on-surface-variant'
                                            "
                                            data-testid="expense-share"
                                            >{{ row.share.text }}</span
                                        >
                                    </span>
                                </a>
                            </li>
                        }
                    </ul>
                }
            } @else {
                <zx-skeleton kind="list" [rows]="5" />
            }
        </section>
    `,
})
export class DashboardExpensesComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly household = input.required<string>();
    readonly month = input.required<string>();
    readonly myId = input<string | null>(null);
    readonly state = input.required<BlockState<ExpensePage>>();
    readonly retry = output();

    protected readonly texts = DASHBOARD_PANEL_TEXTS;
    protected readonly monthLabel = computed(() => monthName(this.month()));
    protected readonly rows = computed(() => {
        const state = this.state();
        if (state.status !== "ready" || state.data === null) {
            return null;
        }
        const ctx = {
            myId: this.myId(),
            now: this.now(),
            timeZone: this.timeZone,
            nameOf: (id: string) => this.directory.nameOf(id),
        };
        return state.data.data.map((expense) => expenseView(expense, ctx));
    });
}
