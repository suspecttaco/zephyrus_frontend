import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { planRows, type DebtPayment, type DirectBalance, type DirectMark, type PlanRow } from "@app/core/balances";
import { MemberDirectory } from "@app/core/groups";
import {
    AlertComponent,
    AvatarComponent,
    BadgeComponent,
    ErrorStateComponent,
    formatMoney,
    ValueFlashDirective,
    type BadgeTone,
} from "@app/shared";
import { BalancesSkeletonComponent } from "./balances-skeleton.component";
import type { BlockState } from "./balances-state.service";
import { BALANCE_TEXTS } from "./balances-texts";

const MAX_STAGGER = 8;

interface Mark {
    text: string;
    tone: BadgeTone;
    icon: string;
}

@Component({
    selector: "zx-payment-plan",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        AvatarComponent,
        BadgeComponent,
        BalancesSkeletonComponent,
        ErrorStateComponent,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "block min-w-0" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:p-gutter-lg"
            [attr.aria-label]="texts.planTitle"
            [attr.aria-busy]="plan().status === 'loading'"
        >
            <div class="flex flex-col gap-0.5">
                <h2 id="plan-heading" class="font-headline text-title-lg text-on-surface">{{ texts.planTitle }}</h2>
                @if (rows(); as list) {
                    @if (list.length === 0) {
                        <span
                            class="zx-content-in font-body text-body-md text-on-surface-variant"
                            data-testid="plan-empty"
                        >
                            {{ texts.planEmpty }}
                        </span>
                    } @else {
                        <span class="font-body text-body-md text-on-surface-variant" data-testid="plan-headline">
                            {{ texts.planHeadline(list.length) }}
                        </span>
                    }
                }
            </div>
            @if (plan().status === "error") {
                <zx-error-state [compact]="true" [error]="plan().error" (retry)="retry.emit()" />
            } @else if (rows(); as list) {
                @if (list.length > 0) {
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.planRegion">
                        @for (row of list; track row.payment.debtorId + row.payment.creditorId; let index = $index) {
                            <li
                                class="zx-item-in grid grid-cols-[minmax(0,1fr)_auto] gap-x-gutter-sm gap-y-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                                [style.--zx-index]="stagger(index)"
                            >
                                <div class="flex min-w-0 items-center gap-gutter-sm md:row-span-2 md:self-center">
                                    <zx-avatar size="md" [name]="plain(row.payment.debtorId)" tone="muted" />
                                    <span
                                        class="min-w-0 font-label text-label-lg text-on-surface [overflow-wrap:anywhere] max-md:truncate"
                                        data-testid="plan-pair"
                                        >{{ pair(row.payment) }}</span
                                    >
                                </div>
                                <span
                                    class="justify-self-end whitespace-nowrap font-mono text-title-md font-medium tabular-nums text-on-surface"
                                    data-testid="plan-amount"
                                    [zxValueFlash]="row.payment.amountInCents"
                                    >{{ money(row.payment.amountInCents) }}</span
                                >
                                @if (markOf(row); as mark) {
                                    <div
                                        class="col-span-2 justify-self-start md:col-span-1 md:col-start-2 md:justify-self-end"
                                    >
                                        <zx-badge
                                            [compact]="true"
                                            [tone]="mark.tone"
                                            [icon]="mark.icon"
                                            data-testid="plan-mark"
                                            >{{ mark.text }}</zx-badge
                                        >
                                    </div>
                                }
                            </li>
                        }
                    </ul>
                }
                <p class="font-body text-body-md text-pretty text-on-surface-variant" data-testid="plan-note">
                    {{ texts.planNote }}
                </p>
                <div>
                    <a
                        class="inline-flex min-h-11 items-center gap-gutter-xs font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-10"
                        data-testid="plan-settle-link"
                        routerLink="/liquidaciones"
                    >
                        <span>{{ texts.planSettleLink }}</span>
                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
                    </a>
                </div>
                @if (direct().status === "error") {
                    <zx-alert variant="warning">{{ texts.directFailed }}</zx-alert>
                }
            } @else {
                <zx-balances-skeleton kind="plan" />
            }
        </section>
    `,
})
export class PaymentPlanComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);

    readonly plan = input.required<BlockState<DebtPayment[]>>();
    readonly direct = input.required<BlockState<DirectBalance[]>>();
    readonly retry = output();

    protected readonly texts = BALANCE_TEXTS;
    protected readonly rows = computed<PlanRow[] | null>(() => {
        const plan = this.plan();
        if (plan.status === "error" || plan.data === null) {
            return null;
        }
        const direct = this.direct();
        return planRows(plan.data, direct.status === "error" ? null : direct.data);
    });

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected plain(userId: string): string {
        return this.directory.nameOf(userId);
    }

    protected pair(payment: DebtPayment): string {
        return this.texts.planPair(this.label(payment.debtorId), this.label(payment.creditorId));
    }

    protected markOf(row: PlanRow): Mark | null {
        return row.mark === null ? null : this.describe(row.mark);
    }

    private label(userId: string): string {
        return this.auth.user()?.id === userId ? this.texts.you : this.directory.nameOf(userId);
    }

    private describe(mark: DirectMark): Mark {
        switch (mark.kind) {
            case "full":
                return { text: this.texts.markFull, tone: "success", icon: "check_circle" };
            case "partial":
                return {
                    text: this.texts.markPartial(formatMoney(mark.directInCents)),
                    tone: "warning",
                    icon: "hourglass_top",
                };
            default:
                return { text: this.texts.markNone, tone: "neutral", icon: "alt_route" };
        }
    }
}
