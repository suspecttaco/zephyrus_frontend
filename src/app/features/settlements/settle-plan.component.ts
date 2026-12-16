import { DOCUMENT } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { planRows, type DebtPayment, type DirectBalance, type DirectMark, type PlanRow } from "@app/core/balances";
import { MemberDirectory } from "@app/core/groups";
import { planAction, type ActionContext, type PlanAction } from "@app/core/settlements";
import {
    AlertComponent,
    AvatarComponent,
    BadgeComponent,
    buttonClasses,
    ErrorStateComponent,
    formatMoney,
    SkeletonComponent,
    ValueFlashDirective,
    type BadgeTone,
    type BlockState,
} from "@app/shared";
import { personOf, type Person } from "./people";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

const MAX_STAGGER = 8;
const PAIRS_ANCHOR = "saldos-por-pares";

interface PlanView {
    key: string;
    debtor: Person;
    creditor: Person;
    amount: number;
    mark: { text: string; tone: BadgeTone; icon: string } | null;
    action: PlanAction;
    query: { de: string; a: string; monto: number } | null;
    mine: boolean;
}

@Component({
    selector: "zx-settle-plan",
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
            } @else if (plan().data) {
                @if (rows().length === 0) {
                    <p class="zx-content-in font-title text-title-md text-on-surface" data-testid="plan-empty">
                        {{ texts.planEmpty }}
                    </p>
                } @else {
                    <p class="font-title text-title-md text-on-surface" data-testid="plan-headline">
                        {{ texts.planHeadline(rows().length) }}
                    </p>
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.planRegion">
                        @for (row of rows(); track row.key; let index = $index) {
                            <li
                                class="zx-item-in flex flex-col gap-gutter-sm rounded border p-gutter-md"
                                [class]="
                                    row.mine ? 'border-primary bg-surface-container-low' : 'border-outline-variant'
                                "
                                data-testid="plan-row"
                                [style.--zx-index]="stagger(index)"
                            >
                                <div class="flex flex-col gap-gutter-sm sm:flex-row sm:items-center sm:justify-between">
                                    <div class="flex min-w-0 items-center gap-gutter-sm">
                                        <zx-avatar
                                            size="sm"
                                            [name]="row.debtor.known ? row.debtor.name : null"
                                            [tone]="row.debtor.known ? 'primary' : 'neutral'"
                                        />
                                        <span
                                            class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                                            data-testid="plan-pair"
                                            >{{ texts.pair(row.debtor, row.creditor) }}</span
                                        >
                                    </div>
                                    <div class="flex flex-col gap-gutter-xs sm:items-end">
                                        <span
                                            class="font-mono text-mono-md tabular-nums text-on-surface"
                                            data-testid="plan-amount"
                                            [zxValueFlash]="row.amount"
                                            >{{ money(row.amount) }}</span
                                        >
                                        @if (row.mark; as mark) {
                                            <zx-badge [tone]="mark.tone" [icon]="mark.icon" data-testid="plan-mark">{{
                                                mark.text
                                            }}</zx-badge>
                                        }
                                    </div>
                                </div>
                                @switch (row.action.kind) {
                                    @case ("settle") {
                                        <div class="flex flex-col gap-gutter-xs sm:items-end">
                                            <a
                                                [class]="primaryClasses"
                                                data-testid="plan-settle"
                                                routerLink="/liquidaciones/nueva"
                                                [queryParams]="row.query"
                                                >{{ texts.planSettle(money(settleAmount(row))) }}</a
                                            >
                                            @if (isPartial(row)) {
                                                <p
                                                    class="m-0 font-label text-label-md text-on-surface-variant sm:text-right"
                                                    data-testid="plan-partial-hint"
                                                >
                                                    {{ texts.partialHint }}
                                                </p>
                                            }
                                        </div>
                                    }
                                    @case ("creditor_waits") {
                                        <p
                                            class="m-0 font-label text-label-md text-on-surface-variant sm:text-right"
                                            data-testid="plan-waits"
                                        >
                                            {{ texts.registeredBy(row.debtor.name) }}
                                        </p>
                                    }
                                    @case ("steps") {
                                        <p
                                            class="m-0 font-label text-label-md text-on-surface-variant"
                                            data-testid="plan-steps"
                                        >
                                            {{ texts.stepsHint(row.debtor) }}
                                            <a
                                                class="inline-flex min-h-11 items-center underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                                href="#saldos-por-pares"
                                                (click)="jumpToPairs($event)"
                                                >{{ texts.stepsLink }}</a
                                            >
                                        </p>
                                    }
                                }
                            </li>
                        }
                    </ul>
                }
                <p class="font-label text-label-md text-on-surface-variant" data-testid="plan-note">
                    {{ texts.planNote }}
                </p>
                @if (direct().status === "error") {
                    <zx-alert variant="warning">{{ texts.directFailed }}</zx-alert>
                }
            } @else {
                <zx-skeleton kind="list" [rows]="2" />
            }
        </section>
    `,
})
export class SettlePlanComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);
    private readonly document = inject(DOCUMENT);

    readonly plan = input.required<BlockState<DebtPayment[]>>();
    readonly direct = input.required<BlockState<DirectBalance[]>>();
    readonly ctx = input.required<ActionContext>();
    readonly retry = output();

    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly rows = computed<PlanView[]>(() => {
        const plan = this.plan();
        if (plan.status === "error" || plan.data === null) {
            return [];
        }
        const direct = this.direct();
        const me = this.auth.user()?.id ?? null;
        return planRows(plan.data, direct.status === "error" ? null : direct.data).map((row) => {
            const debtor = personOf(row.payment.debtorId, me, this.directory);
            const creditor = personOf(row.payment.creditorId, me, this.directory);
            const action = planAction(row, this.ctx());
            return {
                key: `${row.payment.debtorId}|${row.payment.creditorId}`,
                debtor,
                creditor,
                amount: row.payment.amountInCents,
                mark: this.describe(row),
                action,
                query:
                    action.kind === "settle"
                        ? { de: row.payment.debtorId, a: row.payment.creditorId, monto: action.amountInCents }
                        : null,
                mine: debtor.isMe || creditor.isMe,
            };
        });
    });

    protected stagger(index: number): number {
        return Math.min(index, MAX_STAGGER);
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected settleAmount(row: PlanView): number {
        return row.action.kind === "settle" ? row.action.amountInCents : row.amount;
    }

    protected isPartial(row: PlanView): boolean {
        return row.action.kind === "settle" && row.action.partial;
    }

    protected jumpToPairs(event: Event): void {
        event.preventDefault();
        const section = this.document.getElementById(PAIRS_ANCHOR);
        section?.scrollIntoView({ block: "start" });
        section?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    }

    private describe(row: PlanRow): PlanView["mark"] {
        if (row.mark === null) {
            return null;
        }
        const mark: DirectMark = row.mark;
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
