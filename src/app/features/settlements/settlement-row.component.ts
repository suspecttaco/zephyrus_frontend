import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { availableActions, type ActionContext, type Settlement, type SettlementAction } from "@app/core/settlements";
import { AvatarComponent, DatePipe, MoneyPipe, ValueFlashDirective } from "@app/shared";
import { personOf, plainName } from "./people";
import { ROW_CHIP_WARNING, SettlementStatusComponent } from "./settlement-status-badge.component";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

type TurnAction = keyof typeof SETTLEMENT_TEXTS.yourTurn;

const TURNS: readonly TurnAction[] = ["notify", "declare", "verify"];

function isTurn(action: SettlementAction): action is TurnAction {
    return (TURNS as readonly string[]).includes(action);
}

@Component({
    selector: "zx-settlement-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, DatePipe, MoneyPipe, RouterLink, SettlementStatusComponent, ValueFlashDirective],
    host: { class: "block min-w-0" },
    template: `
        <a
            class="flex items-center justify-between gap-gutter-sm rounded-md border border-outline-variant bg-surface-container-low p-gutter-md transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:gap-gutter-md"
            [routerLink]="['/liquidaciones', settlement().id]"
            data-testid="settlement-link"
        >
            <span class="flex min-w-0 items-center gap-gutter-sm">
                <zx-avatar size="row" [tone]="debtor().isMe ? 'primary' : 'muted'" [name]="avatarName()" />
                <span class="flex min-w-0 flex-col gap-1">
                    <span
                        class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]"
                        data-testid="settlement-pair"
                        >{{ texts.pair(debtor(), creditor()) }}</span
                    >
                    <span class="flex flex-wrap items-center gap-gutter-xs">
                        <zx-settlement-status [status]="settlement().status" />
                        @if (turn(); as key) {
                            <span [class]="turnClasses" data-testid="your-turn">
                                <span class="material-symbols-outlined text-[14px]" aria-hidden="true">bolt</span>
                                <span>{{ texts.yourTurn[key] }}</span>
                            </span>
                        }
                    </span>
                    <span class="font-label text-label-sm text-on-surface-variant" data-testid="settlement-dates">{{
                        settlement().createdAt | zxDate
                    }}</span>
                </span>
            </span>
            <span
                class="shrink-0 whitespace-nowrap font-mono text-title-md font-medium tabular-nums text-on-surface"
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

    readonly settlement = input.required<Settlement>();
    readonly ctx = input.required<ActionContext>();

    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly debtor = computed(() =>
        personOf(this.settlement().fromUserId, this.auth.user()?.id ?? null, this.directory),
    );
    protected readonly creditor = computed(() =>
        personOf(this.settlement().toUserId, this.auth.user()?.id ?? null, this.directory),
    );
    protected readonly turnClasses = ROW_CHIP_WARNING;
    protected readonly avatarName = computed(() => plainName(this.settlement().fromUserId, this.directory));
    protected readonly turn = computed<TurnAction | null>(
        () => availableActions(this.settlement(), this.ctx()).find(isTurn) ?? null,
    );
}
