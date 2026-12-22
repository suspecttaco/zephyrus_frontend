import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { netState, type NetBalance } from "@app/core/balances";
import { AvatarComponent, BadgeComponent, formatMoney, ValueFlashDirective, type BadgeTone } from "@app/shared";
import { BALANCE_TEXTS } from "./balances-texts";

const BADGES = {
    credit: { tone: "success", icon: "trending_up", amountClass: "text-success" },
    debit: { tone: "error", icon: "trending_down", amountClass: "text-error" },
    even: { tone: "neutral", icon: "check", amountClass: "text-on-surface" },
} satisfies Record<"credit" | "debit" | "even", { tone: BadgeTone; icon: string; amountClass: string }>;

@Component({
    selector: "zx-member-balance-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AvatarComponent, BadgeComponent, ValueFlashDirective],
    host: {
        class: "flex h-full min-w-0 flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-md md:justify-between md:gap-gutter-md",
    },
    template: `
        <div class="flex min-w-0 items-center gap-gutter-sm">
            <zx-avatar size="xl" [name]="name()" [tone]="isMe() ? 'primary' : 'muted'" />
            <div class="flex min-w-0 flex-col">
                <p class="font-label text-label-lg text-on-surface [overflow-wrap:anywhere]" data-testid="member-name">
                    {{ displayName() }}
                </p>
                @if (paidInCents() !== null) {
                    <p class="font-body text-body-md tabular-nums text-on-surface-variant" data-testid="paid-line">
                        {{ paidText() }}
                    </p>
                }
                @if (former()) {
                    <p class="font-label text-label-md text-on-surface-variant" data-testid="former-note">
                        {{ texts.formerMember }}
                    </p>
                }
            </div>
        </div>
        <div class="flex items-center justify-between gap-gutter-sm border-t border-outline-variant pt-gutter-sm">
            <zx-badge [compact]="true" [tone]="view().tone" [icon]="view().icon">{{ badgeText() }}</zx-badge>
            <span
                class="whitespace-nowrap font-mono text-title-md font-medium tabular-nums"
                [class]="view().amountClass"
                data-testid="net-amount"
                [zxValueFlash]="amountText()"
                >{{ amountText() }}</span
            >
        </div>
    `,
})
export class MemberBalanceCardComponent {
    readonly net = input.required<NetBalance>();
    readonly name = input.required<string>();
    readonly isMe = input(false);
    readonly paidInCents = input<number | null>(null);
    readonly former = input(false);

    protected readonly texts = BALANCE_TEXTS;
    protected readonly state = computed(() => netState(this.net().netInCents));
    protected readonly view = computed(() => BADGES[this.state()]);
    protected readonly displayName = computed(() =>
        this.isMe() ? `${this.name()} ${this.texts.youTag}` : this.name(),
    );
    protected readonly amountText = computed(() => formatMoney(this.net().netInCents, { sign: "always" }));
    protected readonly paidText = computed(() => this.texts.paidLine(formatMoney(this.paidInCents() ?? 0)));
    protected readonly badgeText = computed(() => {
        const state = this.state();
        if (state === "credit") {
            return this.texts.badgeCredit;
        }
        return state === "debit" ? this.texts.badgeDebit : this.texts.badgeEven;
    });
}
