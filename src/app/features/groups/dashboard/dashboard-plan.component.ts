import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import type { DebtPayment, DirectBalance } from "@app/core/balances";
import { describeApiError } from "@app/core/api";
import { MemberDirectory } from "@app/core/groups";
import { settleLink, type ActionContext } from "@app/core/settlements";
import { ErrorStateComponent, SkeletonComponent, type BlockState } from "@app/shared";
import { DASHBOARD_PANEL_TEXTS } from "./dashboard-texts";
import { planViews } from "./household-dashboard-model";

const BUTTON =
    "inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-gutter-md font-label text-label-md " +
    "transition duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-9";

@Component({
    selector: "zx-dashboard-plan",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ErrorStateComponent, RouterLink, SkeletonComponent],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="zx-item-in flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg"
            style="--zx-index: 6"
            aria-labelledby="dashboard-plan"
            data-testid="dashboard-plan"
        >
            <div class="flex items-center justify-between gap-gutter-sm">
                <h2 id="dashboard-plan" class="font-headline text-headline-md text-on-surface">
                    {{ texts.planTitle }}
                </h2>
                <a
                    class="inline-flex min-h-11 items-center whitespace-nowrap font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-0"
                    routerLink="/balances"
                    >{{ texts.viewBalances }}</a
                >
            </div>
            @if (plan().status === "error") {
                <zx-error-state [compact]="true" [error]="plan().error" (retry)="retry.emit()" />
            } @else if (rows(); as list) {
                @if (list.length === 0) {
                    <p class="zx-content-in font-body text-body-md text-on-surface-variant" data-testid="plan-empty">
                        {{ texts.nothingToSettle }}
                    </p>
                } @else {
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0">
                        @for (row of list; track row.key; let index = $index) {
                            <li
                                class="zx-item-in flex items-center justify-between gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                                [style.--zx-index]="index"
                                data-testid="plan-row"
                            >
                                <div class="min-w-0">
                                    <p
                                        class="truncate font-label text-label-lg text-on-surface"
                                        [id]="'plan-pair-' + index"
                                        [title]="row.pair"
                                        data-testid="plan-pair"
                                    >
                                        {{ row.pair }}
                                    </p>
                                    <p
                                        class="font-mono text-mono-md tabular-nums"
                                        [class]="row.mine ? 'text-success' : 'text-on-surface-variant'"
                                        data-testid="plan-amount"
                                    >
                                        {{ row.amount }}
                                    </p>
                                </div>
                                @if (row.settle) {
                                    <a
                                        class="zx-content-in"
                                        [class]="primary"
                                        [routerLink]="settleLink(row.settle)"
                                        [relativeTo]="null"
                                        queryParamsHandling="preserve"
                                        [attr.aria-describedby]="'plan-pair-' + index"
                                        data-testid="plan-settle"
                                        >{{ texts.settle }}</a
                                    >
                                } @else {
                                    <a
                                        class="zx-content-in"
                                        [class]="secondary"
                                        routerLink="/balances"
                                        [attr.aria-describedby]="'plan-pair-' + index"
                                        data-testid="plan-detail"
                                        >{{ texts.detail }}</a
                                    >
                                }
                            </li>
                        }
                    </ul>
                }
            } @else {
                <zx-skeleton kind="list" [rows]="3" />
            }
            @if (plan().status === "ready" && direct().status === "error") {
                <div
                    class="zx-content-in flex flex-wrap items-center justify-between gap-gutter-sm"
                    role="alert"
                    data-testid="plan-direct-error"
                >
                    <p class="font-body text-body-md text-on-surface-variant">{{ directError() }}</p>
                    <button
                        type="button"
                        class="min-h-11 rounded-full font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        (click)="retryDirect.emit()"
                    >
                        {{ texts.retry }}
                    </button>
                </div>
            }
        </section>
    `,
})
export class DashboardPlanComponent {
    private readonly directory = inject(MemberDirectory);

    readonly plan = input.required<BlockState<DebtPayment[]>>();
    readonly direct = input.required<BlockState<DirectBalance[]>>();
    readonly ctx = input.required<ActionContext>();
    readonly retry = output();
    readonly retryDirect = output();

    protected readonly texts = DASHBOARD_PANEL_TEXTS;
    protected readonly settleLink = settleLink;
    protected readonly directError = computed(() => describeApiError(this.direct().error));
    protected readonly primary = `${BUTTON} bg-primary text-on-primary hover:opacity-95`;
    protected readonly secondary = `${BUTTON} border border-outline-variant bg-surface text-on-surface hover:bg-surface-container`;
    // Sin saldo directo no se sabe quién puede saldar: se espera a que responda (o falle) antes de ofrecer botones.
    protected readonly rows = computed(() => {
        const plan = this.plan();
        const direct = this.direct();
        if (plan.status !== "ready" || plan.data === null || (direct.status !== "ready" && direct.status !== "error")) {
            return null;
        }
        return planViews(plan.data, direct.status === "error" ? null : direct.data, this.ctx(), (id) =>
            this.directory.nameOf(id),
        );
    });
}
