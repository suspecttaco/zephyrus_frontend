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
    host: { class: "flex h-full flex-col gap-gutter-md rounded border border-outline-variant bg-surface p-gutter-lg" },
    template: `
        <div class="flex min-w-0 items-center gap-gutter-md">
            <zx-avatar size="lg" [name]="known() ? displayName() : null" [tone]="known() ? 'primary' : 'neutral'" />
            <div class="flex min-w-0 flex-col gap-gutter-xs">
                <p class="font-title text-title-md text-on-surface [overflow-wrap:anywhere]">{{ displayName() }}</p>
                @if (paidInCents() !== null) {
                    <p class="font-label text-label-md text-on-surface-variant" data-testid="paid-line">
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
        <div class="mt-auto flex flex-wrap items-center justify-between gap-gutter-sm">
            <zx-badge [tone]="view().tone" [icon]="view().icon">{{ badgeText() }}</zx-badge>
            <span
                class="font-mono text-mono-md tabular-nums"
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
    readonly known = input(true);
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
