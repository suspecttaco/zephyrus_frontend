import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { CardDirective, MoneyPipe, ProgressBarComponent, ValueFlashDirective } from "@app/shared";
import { chargedDebt, isCredit, usagePercent, type AccountSummary } from "./account-model";
import { ACCOUNT_TEXTS } from "./accounts-texts";
import { isKnown, owedOf } from "./own-vs-owed";

const CARD = "flex h-full flex-col gap-gutter-sm";
const VALUE = "w-fit rounded-sm font-headline text-headline-md tabular-nums";

@Component({
    selector: "zx-account-metrics",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [CardDirective, MoneyPipe, NgTemplateOutlet, ProgressBarComponent, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            aria-labelledby="account-metrics"
            class="grid grid-cols-1 items-stretch gap-gutter-md"
            [class]="columns()"
        >
            <h2 id="account-metrics" class="sr-only">{{ texts.metricsRegion }}</h2>
            @if (credit()) {
                <article zxCard [class]="card" data-testid="debt-card">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.chargedDebt }}</span>
                    <p
                        [class]="value + ' text-on-surface'"
                        [zxValueFlash]="data().balanceInCents"
                        [zxValueFlashKey]="data().accountId + ':balance'"
                    >
                        {{ charged() | zxMoney }}
                    </p>
                    <dl class="m-0 flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-sm">
                        <div class="flex items-baseline justify-between gap-gutter-sm">
                            <dt class="font-label text-label-md text-on-surface-variant">{{ texts.totalDebt }}</dt>
                            <dd
                                class="m-0 rounded-sm font-label text-label-lg tabular-nums text-on-surface"
                                [zxValueFlash]="data().totalDebtInCents"
                                [zxValueFlashKey]="data().accountId + ':debt'"
                            >
                                {{ data().totalDebtInCents | zxMoney }}
                            </dd>
                        </div>
                        @if (data().balanceInFavorInCents > 0) {
                            <div class="zx-content-in flex items-baseline justify-between gap-gutter-sm">
                                <dt class="font-label text-label-md text-on-surface-variant">
                                    {{ texts.balanceInFavor }}
                                </dt>
                                <dd
                                    class="m-0 rounded-sm font-label text-label-lg tabular-nums text-success"
                                    [zxValueFlash]="data().balanceInFavorInCents"
                                    [zxValueFlashKey]="data().accountId + ':favor'"
                                >
                                    {{ data().balanceInFavorInCents | zxMoney }}
                                </dd>
                            </div>
                        }
                    </dl>
                    <span class="text-body-md text-on-surface-variant">{{
                        texts.includesInstallments(data().installmentDebtInCents | zxMoney)
                    }}</span>
                </article>
                <article zxCard [class]="card">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.availableCredit }}</span>
                    <p
                        [class]="value + ' text-success'"
                        [zxValueFlash]="data().availableCreditInCents"
                        [zxValueFlashKey]="data().accountId + ':available'"
                    >
                        {{ data().availableCreditInCents | zxMoney }}
                    </p>
                    <span class="text-body-md text-on-surface-variant">{{
                        texts.totalLimit(data().creditLimitInCents | zxMoney)
                    }}</span>
                    <zx-progress-bar [label]="texts.usageLabel" [value]="usage()" [valueText]="texts.usage(usage())" />
                </article>
                @if (owed() > 0) {
                    <article zxCard [class]="card + ' zx-content-in'" data-testid="owed-card">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.owedToMe }}</span>
                        <p
                            [class]="value + ' text-on-surface'"
                            [zxValueFlash]="owed()"
                            [zxValueFlashKey]="data().accountId + ':owed'"
                        >
                            {{ owed() | zxMoney }}
                        </p>
                        @if (ownShare() !== null) {
                            <dl
                                class="zx-content-in m-0 flex flex-col gap-gutter-xs border-t border-outline-variant pt-gutter-sm"
                                data-testid="own-card"
                            >
                                <div class="flex items-baseline justify-between gap-gutter-sm">
                                    <dt class="font-label text-label-md text-on-surface-variant">
                                        {{ texts.ownShare }}
                                    </dt>
                                    <dd
                                        class="m-0 rounded-sm font-label text-label-lg tabular-nums text-on-surface"
                                        [zxValueFlash]="ownShare() ?? 0"
                                        [zxValueFlashKey]="data().accountId + ':own'"
                                    >
                                        {{ ownShare() ?? 0 | zxMoney }}
                                    </dd>
                                </div>
                                <div class="text-body-md text-on-surface-variant">{{ texts.ownShareNote }}</div>
                            </dl>
                        }
                        <ng-container [ngTemplateOutlet]="debtsLink" />
                    </article>
                } @else if (owedKnown()) {
                    <article zxCard [class]="card + ' zx-content-in'" data-testid="owed-card-empty">
                        <span class="font-label text-label-md text-on-surface-variant">{{ texts.owedToMe }}</span>
                        <p class="m-0 text-body-md text-on-surface-variant" data-testid="nobody-owes">
                            {{ texts.nobodyOwes }}
                        </p>
                    </article>
                }
            } @else {
                <article zxCard [class]="card">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.balance }}</span>
                    <p
                        [class]="value"
                        [class.text-error]="data().balanceInCents < 0"
                        [class.text-success]="data().balanceInCents >= 0"
                        [zxValueFlash]="data().balanceInCents"
                        [zxValueFlashKey]="data().accountId + ':balance'"
                    >
                        {{ data().balanceInCents | zxMoney }}
                    </p>
                </article>
                @if (owed() > 0) {
                    <article zxCard [class]="card + ' zx-content-in'" data-testid="owed-card">
                        <span class="font-label text-label-md text-on-surface-variant">{{
                            texts.owedToMeAccount
                        }}</span>
                        <p
                            [class]="value + ' text-on-surface'"
                            [zxValueFlash]="owed()"
                            [zxValueFlashKey]="data().accountId + ':owed'"
                        >
                            {{ owed() | zxMoney }}
                        </p>
                        <span class="text-body-md text-on-surface-variant">{{ texts.owedToMeAccountNote }}</span>
                        <ng-container [ngTemplateOutlet]="debtsLink" />
                    </article>
                }
            }
        </section>
        <ng-template #debtsLink>
            <a
                class="inline-flex min-h-11 w-fit items-center rounded font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                routerLink="/personas/deudas"
                [queryParams]="{ cuenta: data().accountId }"
                data-testid="owed-debts-link"
                >{{ texts.viewAccountDebts }}<span class="sr-only"> ({{ data().name }})</span></a
            >
        </ng-template>
    `,
})
export class AccountMetricsComponent {
    readonly data = input.required<AccountSummary>();

    protected readonly texts = ACCOUNT_TEXTS;
    protected readonly card = CARD;
    protected readonly value = VALUE;
    protected readonly credit = computed(() => isCredit(this.data().type));
    protected readonly charged = computed(() => chargedDebt(this.data().balanceInCents));
    protected readonly usage = computed(() =>
        usagePercent(this.data().creditLimitInCents, this.data().availableCreditInCents),
    );
    protected readonly owedKnown = computed(() => isKnown(this.data().owedToMeInCents));
    protected readonly owed = computed(() => owedOf(this.data().owedToMeInCents));
    protected readonly ownShare = computed(() => {
        const share = this.data().ownShareInCents;
        return isKnown(share) ? share : null;
    });
    protected readonly columns = computed(() => {
        const count = this.credit() ? 2 + (this.owed() > 0 || this.owedKnown() ? 1 : 0) : this.owed() > 0 ? 2 : 1;
        return count === 3 ? "md:grid-cols-3" : count === 2 ? "md:grid-cols-2" : "";
    });
}
