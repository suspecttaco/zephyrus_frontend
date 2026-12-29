import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { EmptyStateComponent, formatMoney, modalLink, MoneyPipe } from "@app/shared";
import { groupAccounts, TYPE_LABELS, type UrgencyInput } from "../account-model";
import { DashboardCreditCardRowComponent } from "./dashboard-credit-card-row.component";
import type { DashboardAccounts, DashboardCard } from "./dashboard-model";
import { BLOCK, BLOCK_TITLE, PILL_ROW_FILLED, TEXT_LINK } from "./dashboard-styles";
import { creditPercentOf } from "./hero-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { limitUsage } from "@app/core/limits/limit-usage";
import { LimitNoticeComponent } from "@app/shared/limit-notice/limit-notice.component";
import { CreateLinkComponent } from "@app/shared/limit-notice/create-link.component";

type AccountItem = DashboardAccounts["items"][number];

@Component({
    selector: "zx-dashboard-accounts",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        DashboardCreditCardRowComponent,
        EmptyStateComponent,
        MoneyPipe,
        RouterLink,
        LimitNoticeComponent,
        CreateLinkComponent,
    ],
    host: { class: "block" },
    template: `
        <section [class]="block" aria-labelledby="dash-accounts-title">
            <div class="flex items-center justify-between gap-gutter-sm">
                <h2 id="dash-accounts-title" [class]="title">{{ texts.accountsTitle }}</h2>
                <a [class]="link" routerLink="/cuentas" data-testid="manage-accounts">{{ texts.manage }}</a>
            </div>
            @if (accounts().items.length === 0) {
                <zx-limit-notice [usage]="accountsLimit" />
                <zx-empty-state
                    icon="account_balance_wallet"
                    [title]="texts.noAccountsTitle"
                    [message]="texts.noAccountsMessage"
                >
                    @if (canWrite()) {
                        <zx-create-link
                            [link]="newAccountLink"
                            [linkClass]="primaryClasses"
                            [blockedBy]="accountsLimit.blockedBy()"
                            >{{ texts.createAccount }}</zx-create-link
                        >
                    }
                </zx-empty-state>
            } @else {
                @for (group of groups(); track group.key) {
                    <section
                        class="flex flex-col gap-gutter-sm border-outline-variant md:gap-3 [&:not(:first-of-type)]:border-t [&:not(:first-of-type)]:pt-gutter-sm md:[&:not(:first-of-type)]:pt-4"
                        [attr.aria-labelledby]="headingId(group.key)"
                        [attr.data-testid]="'type-section-' + group.key"
                    >
                        <h3
                            [id]="headingId(group.key)"
                            class="m-0 font-label text-label-md uppercase tracking-wider text-on-surface-variant md:text-xs"
                        >
                            {{ group.heading }}
                            @if (group.key === "CREDIT" && creditHeading(); as heading) {
                                <span data-testid="credit-heading">· {{ heading }}</span>
                            }
                        </h3>
                        <ul role="list" class="m-0 flex list-none flex-col gap-gutter-sm p-0 md:gap-3">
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
                                            class="flex items-center justify-between gap-gutter-sm rounded-md transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:-mx-gutter-sm md:px-gutter-sm md:py-1 md:text-sm"
                                        >
                                            <span class="flex min-w-0 flex-col">
                                                <span
                                                    class="break-words font-title text-title-md text-on-surface md:text-sm md:font-medium"
                                                    >{{ item.name }}</span
                                                >
                                                @if (item.type === "DEBIT") {
                                                    <span
                                                        class="font-body text-body-md text-on-surface-variant md:text-xs"
                                                        >{{ texts.debitAccount }}</span
                                                    >
                                                }
                                            </span>
                                            <span
                                                class="shrink-0 text-right font-mono text-title-md tabular-nums whitespace-nowrap md:text-sm md:font-medium"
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

    protected readonly newAccountLink = modalLink("cuenta", "nueva");
    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly block = BLOCK.replace("md:gap-4", "md:gap-5");
    protected readonly title = BLOCK_TITLE;
    protected readonly link = TEXT_LINK;
    protected readonly primaryClasses = PILL_ROW_FILLED;
    private readonly cardsById = computed(() => new Map(this.cards().map((card) => [card.accountId, card])));
    protected readonly groups = computed(() => {
        const urgency = new Map<string, UrgencyInput>(this.cardsById());
        const byType = groupAccounts<AccountItem>(this.accounts().items, urgency);
        const credit = byType.find((group) => group.type === "CREDIT");
        const debit = byType.find((group) => group.type === "DEBIT");
        const cash = byType.find((group) => group.type === "CASH");
        const views: { key: string; heading: string; accounts: readonly AccountItem[]; offset: number }[] = [];
        let offset = 0;
        if (credit) {
            views.push({ key: "CREDIT", heading: TYPE_LABELS.CREDIT, accounts: credit.accounts, offset });
            offset += credit.accounts.length;
        }
        // El mockup lista débito por saldo descendente y el efectivo al final.
        const byBalance = (items: readonly AccountItem[] = []) =>
            [...items].sort((left, right) => right.balanceInCents - left.balanceInCents);
        const cheap = [...byBalance(debit?.accounts), ...byBalance(cash?.accounts)];
        if (cheap.length > 0) {
            views.push({
                key: "DEBIT_CASH",
                heading: DASHBOARD_TEXTS.debitAndCash(debit?.accounts.length ?? 0, cash?.accounts.length ?? 0),
                accounts: cheap,
                offset,
            });
        }
        return views;
    });
    protected readonly creditHeading = computed(() => {
        const cards = this.cards();
        if (cards.length === 0) {
            return null;
        }
        const due = cards.reduce((sum, card) => sum + card.dueThisMonthInCents, 0);
        return DASHBOARD_TEXTS.creditHeading(creditPercentOf(this.accounts()), formatMoney(due));
    });
    protected cardOf(id: string): DashboardCard | null {
        return this.cardsById().get(id) ?? null;
    }

    protected headingId(key: string): string {
        return `dash-accounts-${key.toLowerCase()}`;
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
    protected readonly accountsLimit = limitUsage({
        resources: ["accounts"],
        enabled: () => this.canWrite() && this.accounts().items.length === 0,
    });
}
