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
    SkeletonComponent,
    ValueFlashDirective,
    type BadgeTone,
} from "@app/shared";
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
        ErrorStateComponent,
        RouterLink,
        SkeletonComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg"
            aria-labelledby="plan-heading"
            [attr.aria-busy]="plan().status === 'loading'"
        >
            <h2 id="plan-heading" class="font-headline text-title-lg text-on-surface">{{ texts.planTitle }}</h2>
            @if (plan().status === "error") {
                <zx-error-state [compact]="true" [error]="plan().error" (retry)="retry.emit()" />
            } @else if (rows(); as list) {
                @if (list.length === 0) {
                    <p class="zx-content-in font-title text-title-md text-on-surface" data-testid="plan-empty">
                        {{ texts.planEmpty }}
                    </p>
                } @else {
                    <p class="font-title text-title-md text-on-surface" data-testid="plan-headline">
                        {{ texts.planHeadline(list.length) }}
                    </p>
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.planRegion">
                        @for (row of list; track row.payment.debtorId + row.payment.creditorId; let index = $index) {
                            <li
                                class="zx-item-in flex flex-col gap-gutter-sm rounded border p-gutter-md sm:flex-row sm:items-center sm:justify-between"
                                [class]="
                                    involvesMe(row.payment)
                                        ? 'border-primary bg-surface-container-low'
                                        : 'border-outline-variant'
                                "
                                [style.--zx-index]="stagger(index)"
                            >
                                <div class="flex min-w-0 items-center gap-gutter-sm">
                                    <zx-avatar
                                        size="sm"
                                        [name]="known(row.payment.debtorId) ? plain(row.payment.debtorId) : null"
                                        [tone]="known(row.payment.debtorId) ? 'primary' : 'neutral'"
                                    />
                                    <span
                                        class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                        data-testid="plan-pair"
                                        >{{ pair(row.payment) }}</span
                                    >
                                </div>
                                <div class="flex flex-col gap-gutter-xs sm:items-end">
                                    <span
                                        class="font-mono text-mono-md tabular-nums text-on-surface"
                                        data-testid="plan-amount"
                                        [zxValueFlash]="row.payment.amountInCents"
                                        >{{ money(row.payment.amountInCents) }}</span
                                    >
                                    @if (markOf(row); as mark) {
                                        <zx-badge [tone]="mark.tone" [icon]="mark.icon" data-testid="plan-mark">{{
                                            mark.text
                                        }}</zx-badge>
                                    }
                                </div>
                            </li>
                        }
                    </ul>
                }
                <p class="font-label text-label-md text-on-surface-variant" data-testid="plan-note">
                    {{ texts.planNote }}
                </p>
                <a
                    class="inline-flex min-h-11 w-fit items-center gap-gutter-xs rounded font-label text-label-lg text-primary underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    data-testid="plan-settle-link"
                    routerLink="/liquidaciones"
                    >{{ texts.planSettleLink }}</a
                >
                @if (direct().status === "error") {
                    <zx-alert variant="warning">{{ texts.directFailed }}</zx-alert>
                }
            } @else {
                <zx-skeleton kind="list" [rows]="2" />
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

    protected known(userId: string): boolean {
        return this.directory.knownName(userId) !== null;
    }

    protected plain(userId: string): string {
        return this.directory.nameOf(userId);
    }

    protected involvesMe(payment: DebtPayment): boolean {
        const me = this.auth.user()?.id;
        return me !== undefined && (payment.debtorId === me || payment.creditorId === me);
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
