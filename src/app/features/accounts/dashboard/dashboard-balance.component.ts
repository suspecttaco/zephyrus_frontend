import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { buttonClasses, CardDirective, formatMoney, MoneyPipe, ValueFlashDirective } from "@app/shared";
import { ACCOUNT_TYPES, TYPE_ICONS, TYPE_LABELS, type AccountType } from "../account-model";
import type { DashboardAccounts } from "./dashboard-model";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

interface TypeBox {
    type: AccountType;
    label: string;
    icon: string;
    cents: number;
    support: string | null;
    tone: string;
}

@Component({
    selector: "zx-dashboard-balance",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CardDirective, MoneyPipe, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            zxCard
            density="compact"
            class="flex h-full flex-col gap-gutter-md"
            aria-labelledby="dash-balance-title"
        >
            <div class="flex items-start justify-between gap-gutter-md">
                <div class="flex min-w-0 flex-col">
                    <h2 id="dash-balance-title" class="font-label text-label-lg text-on-surface-variant">
                        {{ texts.totalAvailable }}
                    </h2>
                    <p
                        class="w-fit max-w-full rounded-sm font-headline text-headline-lg tabular-nums break-words"
                        [class]="accounts().assetsInCents < 0 ? 'text-error' : 'text-on-surface'"
                        [zxValueFlash]="accounts().assetsInCents"
                        data-testid="assets"
                    >
                        {{ accounts().assetsInCents | zxMoney }}
                    </p>
                </div>
                <a [class]="linkClasses" routerLink="/cuentas">
                    <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_forward</span>
                    {{ texts.manageAccounts }}
                </a>
            </div>

            @if (boxes().length > 0) {
                <ul role="list" class="m-0 flex list-none gap-gutter-sm p-0" data-testid="type-boxes">
                    @for (box of boxes(); track box.type; let i = $index) {
                        <li
                            class="zx-item-in flex min-w-0 flex-1 flex-col rounded bg-surface-container-low px-gutter-sm py-gutter-xs"
                            [style.--zx-index]="i"
                            [attr.data-testid]="'type-box-' + box.type"
                        >
                            <span
                                class="flex items-center gap-gutter-xs font-label text-label-md text-on-surface-variant"
                            >
                                <span class="material-symbols-outlined text-body-md" aria-hidden="true">{{
                                    box.icon
                                }}</span>
                                {{ box.label }}
                            </span>
                            <span
                                class="w-fit max-w-full rounded-sm font-mono text-mono-md tabular-nums break-words"
                                [class]="box.tone"
                                [zxValueFlash]="box.cents"
                                [zxValueFlashKey]="'balance:' + box.type"
                            >
                                {{ box.cents | zxMoney }}
                            </span>
                            @if (box.support; as support) {
                                <span class="font-label text-label-sm text-on-surface-variant break-words">{{
                                    support
                                }}</span>
                            }
                        </li>
                    }
                </ul>
            }

            <dl
                class="m-0 flex flex-wrap items-baseline gap-x-gutter-lg gap-y-gutter-xs font-label text-label-md text-on-surface-variant"
            >
                <div class="flex items-baseline gap-gutter-xs">
                    <dt>{{ texts.netWorth }}</dt>
                    <dd
                        class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums"
                        [class]="accounts().netWorthInCents < 0 ? 'text-error' : 'text-on-surface'"
                        [zxValueFlash]="accounts().netWorthInCents"
                        data-testid="net-worth"
                    >
                        {{ accounts().netWorthInCents | zxMoney }}
                    </dd>
                </div>
                <div class="flex items-baseline gap-gutter-xs">
                    <dt>{{ texts.installmentDebt }}</dt>
                    <dd
                        class="m-0 w-fit rounded-sm font-mono text-mono-md tabular-nums text-on-surface"
                        [zxValueFlash]="accounts().installmentDebtInCents"
                        data-testid="installment-debt"
                    >
                        {{ accounts().installmentDebtInCents | zxMoney }}
                    </dd>
                </div>
            </dl>
        </section>
    `,
})
export class DashboardBalanceComponent {
    readonly accounts = input.required<DashboardAccounts>();

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly linkClasses = buttonClasses("secondary");
    protected readonly boxes = computed((): TypeBox[] =>
        [...this.accounts().byType]
            .sort((a, b) => ACCOUNT_TYPES.indexOf(a.type) - ACCOUNT_TYPES.indexOf(b.type))
            .map((group) => {
                const credit = group.type === "CREDIT";
                const cents = credit ? this.accounts().availableCreditInCents : group.balanceInCents;
                return {
                    type: group.type,
                    label: credit ? DASHBOARD_TEXTS.creditBox : TYPE_LABELS[group.type],
                    icon: TYPE_ICONS[group.type],
                    cents,
                    support: credit
                        ? DASHBOARD_TEXTS.creditBoxSupport(
                              formatMoney(group.balanceInCents),
                              formatMoney(this.accounts().creditLimitInCents),
                          )
                        : null,
                    tone: credit ? "text-success" : cents < 0 ? "text-error" : "text-on-surface",
                };
            }),
    );
}
