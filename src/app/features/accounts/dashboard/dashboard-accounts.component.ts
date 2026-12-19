import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    buttonClasses,
    CardDirective,
    EmptyStateComponent,
    formatMoney,
    MoneyPipe,
    SplitBarComponent,
    ValueFlashDirective,
} from "@app/shared";
import { ACCOUNT_TEXTS } from "../accounts-texts";
import { groupAccounts, TYPE_ICONS, TYPE_LABELS, type AccountType, type UrgencyInput } from "../account-model";
import { owedOf, splitFill, sumCards } from "../own-vs-owed";
import { DashboardCreditCardRowComponent } from "./dashboard-credit-card-row.component";
import type { DashboardAccounts, DashboardCard } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { OwnOwedLegendComponent } from "./own-owed-legend.component";

type AccountItem = DashboardAccounts["items"][number];

@Component({
    selector: "zx-dashboard-accounts",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        CardDirective,
        DashboardCreditCardRowComponent,
        EmptyStateComponent,
        MoneyPipe,
        OwnOwedLegendComponent,
        RouterLink,
        SplitBarComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section zxCard density="compact" class="flex flex-col gap-gutter-sm" aria-labelledby="dash-accounts-title">
            <h2 id="dash-accounts-title" class="font-title text-title-lg text-on-surface">{{ texts.myAccounts }}</h2>
            @if (accounts().items.length === 0) {
                <zx-empty-state
                    icon="account_balance_wallet"
                    [title]="texts.noAccountsTitle"
                    [message]="texts.noAccountsMessage"
                >
                    @if (canWrite()) {
                        <a [class]="primaryClasses" routerLink="/cuentas/nueva">{{ texts.createAccount }}</a>
                    }
                </zx-empty-state>
            } @else {
                @for (group of groups(); track group.type) {
                    <section
                        class="flex flex-col gap-gutter-xs"
                        [attr.aria-labelledby]="headingId(group.type)"
                        [attr.data-testid]="'type-section-' + group.type"
                    >
                        <h3
                            [id]="headingId(group.type)"
                            class="flex flex-wrap items-baseline gap-x-gutter-sm font-label text-label-lg text-on-surface-variant"
                        >
                            {{ group.label }}
                            <span class="font-label text-label-md">{{ group.countText }}</span>
                        </h3>
                        @if (group.type === "CREDIT" && yourCards(); as mine) {
                            <div
                                class="zx-content-in flex flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-sm"
                                role="group"
                                aria-labelledby="dash-your-cards-title"
                                data-testid="your-cards"
                            >
                                <span
                                    id="dash-your-cards-title"
                                    class="font-label text-label-lg text-on-surface-variant"
                                    >{{ texts.yourCardsTitle }}</span
                                >
                                <zx-split-bar
                                    [label]="texts.yourCardsLabel(money(mine.ownInCents), money(mine.owedInCents))"
                                    [ownPercent]="mine.fill.ownPercent"
                                    [owedPercent]="mine.fill.owedPercent"
                                />
                                <zx-own-owed-legend
                                    [own]="mine.ownInCents"
                                    [owed]="mine.owedInCents"
                                    ownTestId="your-cards-own"
                                    owedTestId="your-cards-owed"
                                    ownKey="your-cards:own"
                                    owedKey="your-cards:owed"
                                />
                            </div>
                        }
                        <ul
                            role="list"
                            class="zx-up m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-gutter-sm p-0"
                        >
                            @for (item of group.accounts; track item.id; let i = $index) {
                                <li
                                    class="zx-item-in min-w-0"
                                    [class.col-span-full]="item.type === 'CREDIT'"
                                    [style.--zx-index]="stagger(group.offset + i)"
                                >
                                    @if (item.type === "CREDIT") {
                                        <zx-dashboard-credit-card-row
                                            [account]="item"
                                            [card]="cardOf(item.id)"
                                            [today]="today()"
                                            [canWrite]="canWrite()"
                                        />
                                    } @else {
                                        <a
                                            [routerLink]="['/cuentas', item.id]"
                                            class="flex min-h-11 items-center gap-gutter-sm rounded border border-outline-variant px-gutter-sm py-gutter-xs transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        >
                                            <span
                                                class="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-surface-container text-on-surface"
                                                aria-hidden="true"
                                            >
                                                <span class="material-symbols-outlined text-title-md">{{
                                                    icons[item.type]
                                                }}</span>
                                            </span>
                                            <span class="flex min-w-0 flex-1 flex-col">
                                                <span class="font-title text-title-md text-on-surface break-words">{{
                                                    item.name
                                                }}</span>
                                                @if (owed(item) > 0) {
                                                    <span
                                                        class="zx-content-in w-fit rounded-sm font-label text-label-md text-on-surface-variant"
                                                        data-testid="account-owed"
                                                        [zxValueFlash]="owed(item)"
                                                        [zxValueFlashKey]="item.id + ':owed'"
                                                    >
                                                        {{ texts.accountOwed(money(owed(item))) }}
                                                    </span>
                                                }
                                            </span>
                                            <span
                                                class="shrink-0 text-right font-mono text-mono-md tabular-nums"
                                                [class]="item.balanceInCents < 0 ? 'text-error' : 'text-on-surface'"
                                            >
                                                {{ item.balanceInCents | zxMoney }}
                                            </span>
                                        </a>
                                    }
                                </li>
                            }
                        </ul>
                    </section>
                }
            }
        </section>
    `,
})
export class DashboardAccountsComponent {
    readonly accounts = input.required<DashboardAccounts>();
    readonly cards = input<readonly DashboardCard[]>([]);
    readonly today = input("");
    readonly canWrite = input(false);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly icons = TYPE_ICONS;
    protected readonly primaryClasses = buttonClasses("primary");
    private readonly cardsById = computed(() => new Map(this.cards().map((card) => [card.accountId, card])));
    protected readonly groups = computed(() => {
        const urgency = new Map<string, UrgencyInput>(this.cardsById());
        let offset = 0;
        return groupAccounts<AccountItem>(this.accounts().items, urgency).map((group) => {
            const view = {
                type: group.type,
                accounts: group.accounts,
                label: TYPE_LABELS[group.type],
                countText: ACCOUNT_TEXTS.typeCount(group.accounts.length),
                offset,
            };
            offset += group.accounts.length;
            return view;
        });
    });
    protected readonly yourCards = computed(() => {
        const sums = sumCards(this.cards());
        return sums.owedInCents > 0 && sums.debtInCents > 0 ? { ...sums, fill: splitFill(100, sums) } : null;
    });

    protected cardOf(id: string): DashboardCard | null {
        return this.cardsById().get(id) ?? null;
    }

    protected owed(item: AccountItem): number {
        return owedOf(item.owedToMeInCents);
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected headingId(type: AccountType): string {
        return `dash-accounts-${type.toLowerCase()}`;
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
