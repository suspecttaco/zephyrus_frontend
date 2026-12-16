import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { availableActions, type ActionContext, type Settlement, type SettlementAction } from "@app/core/settlements";
import {
    AvatarComponent,
    BadgeComponent,
    DatePipe,
    formatDate,
    MoneyPipe,
    NOW,
    TIME_ZONE,
    ValueFlashDirective,
} from "@app/shared";
import { personOf } from "./people";
import { SettlementStatusComponent } from "./settlement-status-badge.component";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

type TurnAction = keyof typeof SETTLEMENT_TEXTS.yourTurn;

const TURNS: readonly TurnAction[] = ["notify", "declare", "verify"];

function isTurn(action: SettlementAction): action is TurnAction {
    return (TURNS as readonly string[]).includes(action);
}

@Component({
    selector: "zx-settlement-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AvatarComponent,
        BadgeComponent,
        DatePipe,
        MoneyPipe,
        RouterLink,
        SettlementStatusComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <a
            class="flex flex-col gap-gutter-sm rounded px-gutter-sm py-gutter-md transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center sm:justify-between"
            [class.bg-surface-container-low]="mine()"
            [routerLink]="['/liquidaciones', settlement().id]"
            data-testid="settlement-link"
        >
            <span class="flex min-w-0 items-start gap-gutter-md">
                <span class="flex shrink-0 -space-x-2" aria-hidden="true">
                    <zx-avatar
                        size="sm"
                        [name]="debtor().known ? debtor().name : null"
                        [tone]="debtor().known ? 'primary' : 'neutral'"
                    />
                    <zx-avatar
                        size="sm"
                        [name]="creditor().known ? creditor().name : null"
                        [tone]="creditor().known ? 'primary' : 'neutral'"
                    />
                </span>
                <span class="flex min-w-0 flex-col gap-gutter-xs">
                    <span
                        class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]"
                        data-testid="settlement-pair"
                        >{{ texts.pair(debtor(), creditor()) }}</span
                    >
                    <span class="flex flex-wrap items-center gap-gutter-xs">
                        <zx-settlement-status [status]="settlement().status" />
                        @if (turn(); as key) {
                            <zx-badge tone="warning" icon="bolt" data-testid="your-turn">{{
                                texts.yourTurn[key]
                            }}</zx-badge>
                        }
                    </span>
                    <span
                        class="font-label text-label-md text-on-surface-variant [overflow-wrap:anywhere]"
                        data-testid="settlement-dates"
                    >
                        {{ settlement().createdAt | zxDate }}
                        @if (settlement().paidAt; as paid) {
                            · {{ texts.paidOn(dateOf(paid)) }}
                        }
                        @if (settlement().verifiedAt; as verified) {
                            · {{ texts.verifiedOn(dateOf(verified)) }}
                        }
                    </span>
                </span>
            </span>
            <span
                class="pl-12 font-mono text-mono-md tabular-nums text-on-surface sm:shrink-0 sm:pl-0 sm:text-right"
                data-testid="settlement-amount"
                [zxValueFlash]="settlement().amountInCents"
                >{{ settlement().amountInCents | zxMoney }}</span
            >
        </a>
    `,
})
export class SettlementRowComponent {
    private readonly directory = inject(MemberDirectory);
    private readonly auth = inject(AuthService);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly settlement = input.required<Settlement>();
    readonly ctx = input.required<ActionContext>();

    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly debtor = computed(() =>
        personOf(this.settlement().fromUserId, this.auth.user()?.id ?? null, this.directory),
    );
    protected readonly creditor = computed(() =>
        personOf(this.settlement().toUserId, this.auth.user()?.id ?? null, this.directory),
    );
    protected readonly mine = computed(() => this.debtor().isMe || this.creditor().isMe);
    protected readonly turn = computed<TurnAction | null>(
        () => availableActions(this.settlement(), this.ctx()).find(isTurn) ?? null,
    );

    protected dateOf(value: string): string {
        return formatDate(value, { now: this.now(), timeZone: this.timeZone }, "medium");
    }
}
