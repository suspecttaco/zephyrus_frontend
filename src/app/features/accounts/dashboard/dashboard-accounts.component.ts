import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    buttonClasses,
    CardDirective,
    EmptyStateComponent,
    MoneyPipe,
    ProgressBarComponent,
    SplitBarComponent,
    ValueFlashDirective,
} from "@app/shared";
import { owedOf, splitDebt, splitFill, type SplitFill } from "../own-vs-owed";
import { TYPE_ICONS, TYPE_LABELS, TYPE_TONES } from "../account-model";
import type { DashboardAccounts } from "./dashboard-model";
import { usagePercentOf } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

@Component({
    selector: "zx-dashboard-accounts",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BadgeComponent,
        CardDirective,
        EmptyStateComponent,
        MoneyPipe,
        ProgressBarComponent,
        RouterLink,
        SplitBarComponent,
        ValueFlashDirective,
    ],
    host: { class: "block" },
    template: `
        <section zxCard class="flex flex-col gap-gutter-lg" aria-labelledby="dash-accounts-title">
            <div class="flex flex-col gap-gutter-md md:flex-row md:items-start md:justify-between">
                <div class="flex min-w-0 flex-col gap-gutter-sm">
                    <h2 id="dash-accounts-title" class="font-label text-label-lg text-on-surface-variant">
                        {{ texts.totalAvailable }}
                    </h2>
                    <p
                        class="w-fit max-w-full rounded-sm font-headline text-display-lg tabular-nums break-words"
                        [class]="accounts().assetsInCents < 0 ? 'text-error' : 'text-on-surface'"
                        [zxValueFlash]="accounts().assetsInCents"
                        data-testid="assets"
                    >
                        {{ accounts().assetsInCents | zxMoney }}
                    </p>
                    @if (accounts().byType.length > 0) {
                        <ul class="m-0 flex list-none flex-wrap gap-gutter-sm p-0" data-testid="type-chips">
                            @for (group of accounts().byType; track group.type) {
                                <li>
                                    <zx-badge [tone]="tones[group.type]" [icon]="icons[group.type]">
                                        {{ group.type === "CREDIT" ? texts.typeCreditUsed : labels[group.type] }}
                                        {{ group.balanceInCents | zxMoney }}
                                    </zx-badge>
                                </li>
                            }
                        </ul>
                    }
                </div>
                <a [class]="linkClasses" routerLink="/cuentas">
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_forward</span>
                    {{ texts.manageAccounts }}
                </a>
            </div>

            <dl class="m-0 grid grid-cols-1 gap-gutter-md sm:grid-cols-3">
                <div class="flex min-w-0 flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-md">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.availableCredit }}</dt>
                    <dd
                        class="m-0 w-fit rounded-sm font-headline text-title-lg tabular-nums text-success"
                        [zxValueFlash]="accounts().availableCreditInCents"
                    >
                        {{ accounts().availableCreditInCents | zxMoney }}
                    </dd>
                </div>
                <div class="flex min-w-0 flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-md">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.installmentDebt }}</dt>
                    <dd
                        class="m-0 w-fit rounded-sm font-headline text-title-lg tabular-nums text-on-surface"
                        [zxValueFlash]="accounts().installmentDebtInCents"
                    >
                        {{ accounts().installmentDebtInCents | zxMoney }}
                    </dd>
                </div>
                <div class="flex min-w-0 flex-col gap-gutter-xs rounded bg-surface-container-low p-gutter-md">
                    <dt class="font-label text-label-md text-on-surface-variant">{{ texts.netWorth }}</dt>
                    <dd
                        class="m-0 w-fit rounded-sm font-headline text-title-lg tabular-nums"
                        [class]="accounts().netWorthInCents < 0 ? 'text-error' : 'text-on-surface'"
                        [zxValueFlash]="accounts().netWorthInCents"
                    >
                        {{ accounts().netWorthInCents | zxMoney }}
                    </dd>
                </div>
            </dl>

            <div class="flex flex-col gap-gutter-sm">
                <h3 id="dash-accounts-list" class="font-title text-title-md text-on-surface">{{ texts.myAccounts }}</h3>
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
                    <ul
                        role="list"
                        class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0"
                        aria-labelledby="dash-accounts-list"
                    >
                        @for (item of accounts().items; track item.id; let i = $index) {
                            <li class="zx-item-in" [style.--zx-index]="stagger(i)">
                                <a
                                    [routerLink]="['/cuentas', item.id]"
                                    class="flex min-h-11 flex-col gap-gutter-xs rounded px-gutter-sm py-gutter-md transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                >
                                    <span class="flex items-center justify-between gap-gutter-md">
                                        <span class="flex min-w-0 flex-wrap items-center gap-gutter-sm">
                                            <span class="font-title text-title-md text-on-surface break-words">{{
                                                item.name
                                            }}</span>
                                            <zx-badge [tone]="tones[item.type]" [icon]="icons[item.type]">{{
                                                labels[item.type]
                                            }}</zx-badge>
                                        </span>
                                        <span
                                            class="shrink-0 text-right font-mono text-mono-md tabular-nums"
                                            [class]="shown(item) < 0 ? 'text-error' : 'text-on-surface'"
                                        >
                                            {{ shown(item) | zxMoney }}
                                        </span>
                                    </span>
                                    @if (item.type === "CREDIT") {
                                        <span class="font-label text-label-md text-on-surface-variant">
                                            {{ texts.typeCreditUsed }} · {{ texts.accountAvailable }}
                                            {{ item.availableCreditInCents | zxMoney }}
                                        </span>
                                        @if (item.creditLimitInCents) {
                                            @if (fill(item); as split) {
                                                <zx-split-bar
                                                    [label]="
                                                        texts.splitLabel(own(item) | zxMoney, owed(item) | zxMoney)
                                                    "
                                                    [ownPercent]="split.ownPercent"
                                                    [owedPercent]="split.owedPercent"
                                                />
                                            } @else {
                                                <zx-progress-bar
                                                    [label]="texts.accountUsage(item.name)"
                                                    [value]="percent(item.usedCreditInCents, item.creditLimitInCents)"
                                                />
                                            }
                                        }
                                        @if (owed(item) > 0) {
                                            <span
                                                class="zx-content-in font-label text-label-md text-on-surface-variant"
                                                data-testid="account-owed"
                                                [zxValueFlash]="owed(item)"
                                                [zxValueFlashKey]="item.id + ':owed'"
                                            >
                                                {{ texts.accountOwedOwn(owed(item) | zxMoney, own(item) | zxMoney) }}
                                            </span>
                                        }
                                    } @else if (owed(item) > 0) {
                                        <span
                                            class="zx-content-in w-fit rounded-sm font-label text-label-md text-on-surface-variant"
                                            data-testid="account-owed"
                                            [zxValueFlash]="owed(item)"
                                            [zxValueFlashKey]="item.id + ':owed'"
                                        >
                                            {{ texts.accountOwed(owed(item) | zxMoney) }}
                                        </span>
                                    }
                                </a>
                            </li>
                        }
                    </ul>
                }
            </div>
        </section>
    `,
})
export class DashboardAccountsComponent {
    readonly accounts = input.required<DashboardAccounts>();
    readonly canWrite = input(false);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly labels = TYPE_LABELS;
    protected readonly icons = TYPE_ICONS;
    protected readonly tones = TYPE_TONES;
    protected readonly primaryClasses = buttonClasses("primary");
    protected readonly linkClasses = buttonClasses("secondary");

    protected shown(item: DashboardAccounts["items"][number]): number {
        return item.type === "CREDIT" ? (item.usedCreditInCents ?? 0) : item.balanceInCents;
    }

    protected percent(used: number | null, limit: number | null): number {
        return used === null ? 0 : (usagePercentOf(used, limit) ?? 0);
    }

    protected owed(item: DashboardAccounts["items"][number]): number {
        return owedOf(item.owedToMeInCents);
    }

    protected own(item: DashboardAccounts["items"][number]): number {
        return item.ownShareInCents ?? 0;
    }

    protected fill(item: DashboardAccounts["items"][number]): SplitFill | null {
        const own = item.ownShareInCents;
        const owed = this.owed(item);
        const used =
            item.usedCreditInCents === null ? null : usagePercentOf(item.usedCreditInCents, item.creditLimitInCents);
        // La lista no trae la deuda total: con parte propia, total = propia + por cobrar; con parte propia 0 todo el relleno es por cobrar.
        const split = item.type === "CREDIT" ? splitDebt((own ?? 0) + owed, own, owed) : null;
        return used === null || split === null ? null : splitFill(used, split);
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
