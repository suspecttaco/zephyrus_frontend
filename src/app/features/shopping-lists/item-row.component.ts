import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import { AuthService } from "@app/core/auth";
import { MemberDirectory } from "@app/core/groups";
import { DatePipe, formatMoney, ValueFlashDirective } from "@app/shared";
import type { ShoppingListItem } from "./shopping-model";
import { SHOPPING_TEXTS } from "./shopping-texts";

export interface BuyRequest {
    item: ShoppingListItem;
    origin: HTMLElement;
}

@Component({
    selector: "zx-item-row",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <div
            class="flex gap-gutter-md p-gutter-md transition-colors duration-state-change sm:p-gutter-lg"
            [class]="
                purchased()
                    ? 'items-start bg-surface-container-low/60'
                    : 'flex-col sm:flex-row sm:items-center sm:justify-between'
            "
            data-testid="item-row"
            [attr.data-state]="item().status"
        >
            <div class="flex min-w-0 items-start gap-gutter-md" [class.flex-1]="purchased()">
                <label class="relative mt-0.5 inline-flex h-6 w-6 shrink-0">
                    <input
                        type="checkbox"
                        class="peer absolute left-1/2 top-1/2 h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-pointer opacity-0 disabled:cursor-not-allowed"
                        data-testid="item-check"
                        [checked]="purchased()"
                        [disabled]="purchased() || !canWrite()"
                        [attr.aria-label]="texts.markPurchased(item().name)"
                        (click)="onCheck($event)"
                    />
                    <span
                        class="pointer-events-none inline-flex h-6 w-6 items-center justify-center rounded transition-colors duration-state-change peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface"
                        [class]="
                            purchased()
                                ? 'bg-primary text-on-primary'
                                : 'border-2 border-outline-variant bg-surface text-transparent'
                        "
                        aria-hidden="true"
                    >
                        @if (purchased()) {
                            <span class="material-symbols-outlined text-[16px]">check</span>
                        }
                    </span>
                </label>
                <div class="flex min-w-0 flex-1 flex-col" [class]="purchased() ? 'gap-1' : 'gap-0.5'">
                    <div class="flex flex-wrap items-center gap-gutter-xs">
                        <span
                            class="font-label text-label-lg transition-colors duration-state-change [overflow-wrap:anywhere]"
                            [class]="purchased() ? 'text-on-surface-variant line-through' : 'text-on-surface'"
                            data-testid="item-name"
                            >{{ item().name }}</span
                        >
                        @if (item().quantity > 1) {
                            <span
                                class="font-mono text-label-md font-normal tabular-nums text-on-surface"
                                data-testid="item-quantity"
                                >{{ texts.quantity(item().quantity) }}</span
                            >
                        }
                    </div>
                    @if (estimate(); as text) {
                        <span
                            class="font-mono text-label-md font-normal tabular-nums text-on-surface-variant"
                            data-testid="item-estimate"
                            >{{ text }}</span
                        >
                    }
                    <span
                        class="font-label text-label-sm text-on-surface-variant [overflow-wrap:anywhere]"
                        data-testid="item-added"
                        >{{ added() }}</span
                    >
                    @if (purchased()) {
                        <div
                            class="flex items-center gap-1 pt-0.5 text-primary"
                            data-testid="item-purchased"
                            [zxValueFlash]="item().purchasedPriceInCents"
                        >
                            <span class="material-symbols-outlined text-[16px]" aria-hidden="true">check_circle</span>
                            <span
                                class="min-w-0 font-mono text-label-md font-normal tabular-nums [overflow-wrap:anywhere]"
                                >{{ buyer() }} · {{ item().purchasedAt | zxDate }} · {{ price() }}</span
                            >
                        </div>
                        <span
                            class="font-label text-label-sm font-medium text-on-surface"
                            data-testid="item-definitive"
                            >{{ texts.definitive }}</span
                        >
                    }
                </div>
            </div>
            @if (!purchased() && canWrite()) {
                <button
                    type="button"
                    class="inline-flex min-h-11 shrink-0 items-center justify-center self-start whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md font-label text-label-md text-on-surface transition duration-state-change hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 md:min-h-10 sm:self-center"
                    data-testid="item-buy"
                    [attr.aria-label]="texts.markPurchased(item().name)"
                    (click)="onBuy($event)"
                >
                    {{ texts.buy }}
                </button>
            }
        </div>
    `,
})
export class ItemRowComponent {
    private readonly auth = inject(AuthService);
    private readonly directory = inject(MemberDirectory);

    readonly item = input.required<ShoppingListItem>();
    readonly canWrite = input(false);
    readonly buy = output<BuyRequest>();

    protected readonly texts = SHOPPING_TEXTS.detail;
    protected readonly purchased = computed(() => this.item().status === "PURCHASED");
    protected readonly estimate = computed(() => {
        const cents = this.item().estimatedPriceInCents;
        return cents === null ? null : this.texts.estimate(formatMoney(cents));
    });
    protected readonly added = computed(() => this.texts.addedBy(this.nameOf(this.item().addedBy)));
    protected readonly buyer = computed(() => {
        const by = this.item().purchasedBy;
        return this.texts.purchasedBy(by === null ? "—" : this.nameOf(by));
    });
    protected readonly price = computed(() => {
        const cents = this.item().purchasedPriceInCents;
        return cents === null ? "—" : formatMoney(cents);
    });

    protected onCheck(event: Event): void {
        // La casilla nunca se marca sola: solo el 200 del servidor la marca.
        event.preventDefault();
        if (!this.purchased() && this.canWrite()) {
            this.buy.emit({ item: this.item(), origin: event.target as HTMLElement });
        }
    }

    protected onBuy(event: Event): void {
        this.buy.emit({ item: this.item(), origin: event.currentTarget as HTMLElement });
    }

    private nameOf(userId: string): string {
        return userId === this.auth.user()?.id ? SHOPPING_TEXTS.you : this.directory.nameOf(userId);
    }
}
