import { DOCUMENT } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { planRows, type DebtPayment, type DirectBalance, type DirectMark, type PlanRow } from "@app/core/balances";
import { MemberDirectory } from "@app/core/groups";
import { planAction, type ActionContext, type PlanAction } from "@app/core/settlements";
import {
    AlertComponent,
    BadgeComponent,
    ErrorStateComponent,
    formatMoney,
    ValueFlashDirective,
    type BadgeTone,
    type BlockState,
} from "@app/shared";
import { personOf, type Person } from "./people";
import { settleLink } from "./settlements-params";
import { SettlementsSkeletonComponent } from "./settlements-skeleton.component";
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
}

@Component({
    selector: "zx-settle-plan",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BadgeComponent,
        ErrorStateComponent,
        RouterLink,
        SettlementsSkeletonComponent,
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
                @if (plan().data && plan().status !== "error") {
                    @if (rows().length === 0) {
                        <span
                            class="zx-content-in font-body text-body-md text-on-surface-variant"
                            data-testid="plan-empty"
                            >{{ texts.planEmpty }}</span
                        >
                    } @else {
                        <span class="font-body text-body-md text-on-surface-variant" data-testid="plan-headline">{{
                            texts.planHeadline(rows().length)
                        }}</span>
                    }
                }
            </div>
            @if (plan().status === "error") {
                <zx-error-state [compact]="true" [error]="plan().error" (retry)="retry.emit()" />
            } @else if (plan().data) {
                @if (rows().length > 0) {
                    <ul class="m-0 flex list-none flex-col gap-gutter-sm p-0" [attr.aria-label]="texts.planRegion">
                        @for (row of rows(); track row.key; let index = $index) {
                            <li
                                class="zx-item-in flex min-w-0 flex-col gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low p-gutter-md"
                                data-testid="plan-row"
                                [style.--zx-index]="stagger(index)"
                            >
                                <div class="flex items-center justify-between gap-gutter-sm">
                                    <span
                                        class="min-w-0 font-label text-label-lg text-on-surface [overflow-wrap:anywhere]"
                                        data-testid="plan-pair"
                                        >{{ texts.pair(row.debtor, row.creditor) }}</span
                                    >
                                    <span
                                        class="shrink-0 whitespace-nowrap font-mono text-title-md font-medium tabular-nums text-on-surface"
                                        data-testid="plan-amount"
                                        [zxValueFlash]="row.amount"
                                        >{{ money(row.amount) }}</span
                                    >
                                </div>
                                @if (row.mark || row.action.kind === "settle") {
                                    <div
                                        class="flex flex-col gap-gutter-sm md:flex-row md:flex-wrap md:items-center md:justify-between"
                                    >
                                        @if (row.mark; as mark) {
                                            <zx-badge
                                                [compact]="true"
                                                [tone]="mark.tone"
                                                [icon]="mark.icon"
                                                data-testid="plan-mark"
                                                >{{ mark.text }}</zx-badge
                                            >
                                        }
                                        @if (row.action.kind === "settle") {
                                            <a
                                                class="inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full bg-primary px-gutter-md font-label text-label-md text-on-primary transition duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 md:min-h-9"
                                                data-testid="plan-settle"
                                                [routerLink]="settleLink(row.query)"
                                                [relativeTo]="null"
                                                queryParamsHandling="preserve"
                                                >{{ texts.planSettle(money(settleAmount(row))) }}</a
                                            >
                                        }
                                    </div>
                                }
                                @switch (row.action.kind) {
                                    @case ("settle") {
                                        @if (isPartial(row)) {
                                            <span
                                                class="font-label text-label-sm text-on-surface-variant"
                                                data-testid="plan-partial-hint"
                                                >{{ texts.partialHint }}</span
                                            >
                                        }
                                    }
                                    @case ("creditor_waits") {
                                        <span
                                            class="font-label text-label-sm text-on-surface-variant [overflow-wrap:anywhere]"
                                            data-testid="plan-waits"
                                            >{{ texts.registeredBy(row.debtor.name) }}</span
                                        >
                                    }
                                    @case ("steps") {
                                        <span
                                            class="font-label text-label-sm text-on-surface-variant"
                                            data-testid="plan-steps"
                                        >
                                            {{ texts.stepsHint(row.debtor) }}
                                            <a
                                                class="inline-flex min-h-11 items-center underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:min-h-9"
                                                href="#saldos-por-pares"
                                                (click)="jumpToPairs($event)"
                                                >{{ texts.stepsLink }}</a
                                            >
                                        </span>
                                    }
                                }
                            </li>
                        }
                    </ul>
                }
                <p class="font-label text-label-sm text-pretty text-on-surface-variant" data-testid="plan-note">
                    {{ texts.planNote }}
                </p>
                @if (direct().status === "error") {
                    <zx-alert variant="warning">{{ texts.directFailed }}</zx-alert>
                }
            } @else {
                <zx-settlements-skeleton kind="plan" />
            }
        </section>
    `,
})
export class SettlePlanComponent {
    protected readonly settleLink = settleLink;
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);
    private readonly document = inject(DOCUMENT);

    readonly plan = input.required<BlockState<DebtPayment[]>>();
    readonly direct = input.required<BlockState<DirectBalance[]>>();
    readonly ctx = input.required<ActionContext>();
    readonly retry = output();

    protected readonly texts = SETTLEMENT_TEXTS;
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
