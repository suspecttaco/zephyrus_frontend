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
            class="flex items-start gap-gutter-md py-gutter-sm"
            data-testid="item-row"
            [attr.data-state]="item().status"
        >
            <label class="relative inline-flex h-11 w-11 shrink-0 items-center justify-center">
                <input
                    type="checkbox"
                    class="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                    data-testid="item-check"
                    [checked]="purchased()"
                    [disabled]="purchased() || !canWrite()"
                    [attr.aria-label]="texts.markPurchased(item().name)"
                    (click)="onCheck($event)"
                />
                <span
                    class="pointer-events-none inline-flex h-5 w-5 items-center justify-center rounded-sm border transition-colors duration-state-change peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface peer-disabled:opacity-60"
                    [class]="
                        purchased()
                            ? 'border-primary bg-primary text-on-primary'
                            : 'border-outline-variant bg-surface text-transparent'
                    "
                    aria-hidden="true"
                >
                    <span class="material-symbols-outlined text-title-md">check</span>
                </span>
            </label>
            <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                <p class="m-0 flex flex-wrap items-baseline gap-x-gutter-sm font-body text-body-md text-on-surface">
                    <span
                        class="transition-colors duration-state-change [overflow-wrap:anywhere]"
                        [class.line-through]="purchased()"
                        [class.text-on-surface-variant]="purchased()"
                        data-testid="item-name"
                        >{{ item().name }}</span
                    >
                    @if (item().quantity > 1) {
                        <span class="font-label text-label-lg text-on-surface-variant" data-testid="item-quantity">{{
                            texts.quantity(item().quantity)
                        }}</span>
                    }
                </p>
                @if (estimate(); as text) {
                    <p class="m-0 text-body-md text-on-surface-variant" data-testid="item-estimate">{{ text }}</p>
                }
                <p class="m-0 text-body-md text-on-surface-variant" data-testid="item-added">{{ added() }}</p>
                @if (purchased()) {
                    <p
                        class="m-0 flex flex-wrap items-center gap-x-gutter-xs text-body-md text-success"
                        data-testid="item-purchased"
                        [zxValueFlash]="item().purchasedPriceInCents"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">check_circle</span>
                        <span>{{ buyer() }} · {{ item().purchasedAt | zxDate }} · {{ price() }}</span>
                    </p>
                    <p class="m-0 font-label text-label-md text-on-surface-variant" data-testid="item-definitive">
                        {{ texts.definitive }}
                    </p>
                }
            </div>
            @if (!purchased() && canWrite()) {
                <button
                    type="button"
                    class="min-h-11 shrink-0 rounded border border-outline-variant bg-surface px-gutter-md font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100"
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
