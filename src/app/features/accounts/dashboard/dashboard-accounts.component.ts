import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    buttonClasses,
    EmptyStateComponent,
    formatMoney,
    MoneyPipe,
    SplitBarComponent,
    ValueFlashDirective,
} from "@app/shared";
import { ACCOUNT_TEXTS } from "../accounts-texts";
import { groupAccounts, TYPE_LABELS, type AccountType, type UrgencyInput } from "../account-model";
import { owedOf, splitFill, sumCards } from "../own-vs-owed";
import { DashboardCreditCardRowComponent } from "./dashboard-credit-card-row.component";
import type { DashboardAccounts, DashboardCard } from "./dashboard-model";
import { BLOCK, BLOCK_TITLE, DIVIDED_LIST, TEXT_LINK } from "./dashboard-styles";
import { creditPercentOf } from "./hero-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { OwnOwedLegendComponent } from "./own-owed-legend.component";

type AccountItem = DashboardAccounts["items"][number];

@Component({
    selector: "zx-dashboard-accounts",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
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
        <section [class]="block" aria-labelledby="dash-accounts-title">
            <div class="flex items-center justify-between gap-gutter-sm">
                <h2 id="dash-accounts-title" [class]="title">{{ texts.accountsTitle }}</h2>
                <a [class]="link" routerLink="/cuentas" data-testid="manage-accounts">{{ texts.manage }}</a>
            </div>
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
                        class="flex flex-col gap-gutter-sm border-outline-variant [&:not(:first-of-type)]:border-t [&:not(:first-of-type)]:pt-gutter-md"
                        [attr.aria-labelledby]="headingId(group.type)"
                        [attr.data-testid]="'type-section-' + group.type"
                    >
                        <h3
                            [id]="headingId(group.type)"
                            class="m-0 flex flex-wrap items-baseline gap-x-gutter-sm font-label text-label-md uppercase tracking-wider text-on-surface-variant"
                        >
                            {{ group.label }}
                            <span>{{ group.countText }}</span>
                            @if (group.type === "CREDIT" && creditHeading(); as heading) {
                                <span data-testid="credit-heading">· {{ heading }}</span>
                            }
                        </h3>
                        @if (group.type === "CREDIT" && yourCards(); as mine) {
                            <div
                                class="zx-content-in flex flex-col gap-gutter-xs rounded-md bg-surface-container-low p-gutter-sm"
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
                            [class]="group.type === 'CREDIT' ? 'm-0 flex list-none flex-col gap-gutter-sm p-0' : list"
                        >
                            @for (item of group.accounts; track item.id; let i = $index) {
                                <li class="zx-item-in min-w-0" [style.--zx-index]="stagger(group.offset + i)">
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
                                            class="-mx-gutter-sm flex min-h-11 items-center justify-between gap-gutter-sm rounded-md px-gutter-sm py-gutter-xs transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        >
                                            <span class="flex min-w-0 flex-col">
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
                                                class="shrink-0 text-right font-mono text-title-md tabular-nums"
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
    protected readonly block = BLOCK;
    protected readonly title = BLOCK_TITLE;
    protected readonly list = DIVIDED_LIST;
    protected readonly link = TEXT_LINK;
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
    protected readonly creditHeading = computed(() => {
        const cards = this.cards();
        if (cards.length === 0) {
            return null;
        }
        const due = cards.reduce((sum, card) => sum + card.dueThisMonthInCents, 0);
        return DASHBOARD_TEXTS.creditHeading(creditPercentOf(this.accounts()), formatMoney(due));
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
