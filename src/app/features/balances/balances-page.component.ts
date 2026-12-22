import { ChangeDetectionStrategy, Component, computed, effect, inject, isDevMode, untracked } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { sumOf, type NetBalance } from "@app/core/balances";
import { ExpenseCategories } from "@app/core/expense-categories";
import { ActiveGroup, MemberDirectory } from "@app/core/groups";
import { EmptyStateComponent, ErrorStateComponent, formatMoney } from "@app/shared";
import { BalancesSkeletonComponent } from "./balances-skeleton.component";
import { BalancesState } from "./balances-state.service";
import { BALANCE_TEXTS } from "./balances-texts";
import { HouseholdSummaryComponent } from "./household-summary.component";
import { MemberBalanceCardComponent } from "./member-balance-card.component";
import { PaymentPlanComponent } from "./payment-plan.component";

const MAX_STAGGER = 8;

@Component({
    selector: "zx-balances-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BalancesSkeletonComponent,
        EmptyStateComponent,
        ErrorStateComponent,
        HouseholdSummaryComponent,
        MemberBalanceCardComponent,
        PaymentPlanComponent,
    ],
    host: { class: "grid grid-cols-1 items-start gap-gutter-lg lg:grid-cols-3" },
    template: `
        <div class="flex min-w-0 flex-col gap-gutter-lg lg:col-span-2">
            <section
                class="flex flex-col gap-gutter-sm"
                [attr.aria-label]="texts.netTitle"
                [attr.aria-busy]="state.nets.state().status === 'loading'"
            >
                <h2 id="net-heading" class="font-headline text-title-lg text-on-surface">{{ texts.netTitle }}</h2>
                @if (state.nets.state().status === "error") {
                    <zx-error-state [error]="state.nets.state().error" (retry)="state.reload('nets')" />
                } @else if (state.nets.state().data; as rows) {
                    @if (rows.length === 0) {
                        <zx-empty-state icon="balance" [title]="texts.netEmpty" [message]="texts.netEmptyMessage" />
                    } @else {
                        <ul
                            class="m-0 flex list-none flex-col gap-gutter-sm p-0 md:grid md:grid-cols-2 md:gap-gutter-md"
                            [attr.aria-label]="texts.netRegion"
                        >
                            @for (row of rows; track row.userId; let index = $index) {
                                <li class="zx-item-in min-w-0" [style.--zx-index]="stagger(index)">
                                    <zx-member-balance-card
                                        [net]="row"
                                        [name]="nameOf(row)"
                                        [isMe]="row.userId === myId()"
                                        [paidInCents]="paidOf(row)"
                                        [former]="isFormer(row)"
                                    />
                                </li>
                            }
                        </ul>
                        @if (balanced()) {
                            <span
                                class="zx-content-in font-label text-label-sm tabular-nums text-on-surface-variant"
                                data-testid="sum-line"
                            >
                                {{ texts.sumLine(zero) }}
                            </span>
                        }
                    }
                } @else {
                    <zx-balances-skeleton kind="cards" />
                }
            </section>

            <zx-payment-plan
                [plan]="state.plan.state()"
                [direct]="state.direct.state()"
                (retry)="state.reload('plan')"
            />
        </div>

        <zx-household-summary [state]="state.summary.state()" (retry)="state.reload('summary')" />
    `,
})
export class BalancesPageComponent {
    private readonly active = inject(ActiveGroup);
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);
    private readonly categories = inject(ExpenseCategories);

    protected readonly state = inject(BalancesState);
    protected readonly texts = BALANCE_TEXTS;
    protected readonly zero = formatMoney(0);
    protected readonly myId = computed(() => this.auth.user()?.id ?? null);
    protected readonly balanced = computed(() => {
        const rows = this.state.nets.state().data;
        if (rows === null || rows.length === 0) {
            return false;
        }
        const total = sumOf(rows.map((row) => row.netInCents));
        if (total !== 0 && isDevMode()) {
            console.warn(`La suma de los balances es ${String(total)} centavos y debería ser 0.`);
        }
        return total === 0;
    });
    private readonly memberIds = computed(() => {
        const members = this.state.members.state().data;
        return members === null ? null : new Set(members.map((member) => member.userId));
    });
    private readonly paid = computed(() => {
        const summary = this.state.summary.state().data;
        return summary === null ? null : new Map(summary.expenses.byPayer.map((p) => [p.userId, p.totalInCents]));
    });

    constructor() {
        this.categories.load();
        effect(() => {
            const id = this.active.activeId();
            if (id !== null) {
                untracked(() => {
                    this.state.loadMain();
                });
            }
        });
    }

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected nameOf(row: NetBalance): string {
        return this.directory.nameOf(row.userId);
    }

    protected paidOf(row: NetBalance): number | null {
        const paid = this.paid();
        return paid === null ? null : (paid.get(row.userId) ?? 0);
    }

    protected isFormer(row: NetBalance): boolean {
        const ids = this.memberIds();
        return ids !== null && !ids.has(row.userId);
    }
}
