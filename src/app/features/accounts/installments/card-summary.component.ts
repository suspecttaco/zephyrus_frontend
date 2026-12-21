import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    ButtonComponent,
    CardDirective,
    DatePipe,
    formatMoney,
    MoneyPipe,
    SHARED_TEXTS,
    ValueFlashDirective,
    type BadgeTone,
} from "@app/shared";
import { chargedDebt, type AccountSummary } from "../account-model";
import { INSTALLMENT_TEXTS } from "./installments-texts";

const WARNING_DAYS = 3;

@Component({
    selector: "zx-card-summary",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, ButtonComponent, CardDirective, DatePipe, MoneyPipe, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        @if (error()) {
            <article zxCard class="zx-content-in flex flex-col items-start gap-gutter-sm" role="alert">
                <h2 class="font-title text-title-md text-on-surface">{{ texts.summaryErrorTitle }}</h2>
                <button zxButton type="button" variant="secondary" (click)="retry.emit()">
                    {{ shared.retry }}
                </button>
            </article>
        } @else if (summary(); as data) {
            <section
                class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 xl:grid-cols-4"
                [attr.aria-label]="texts.summaryRegion"
            >
                <article zxCard style="--zx-index: 0" class="zx-item-in flex flex-col gap-gutter-sm">
                    <h2 class="font-label text-label-md text-on-surface-variant">{{ texts.debtTitle }}</h2>
                    <p
                        class="w-fit rounded-sm font-headline text-headline-md tabular-nums"
                        [class]="data.totalDebtInCents > 0 ? 'text-error' : 'text-on-surface'"
                        [zxValueFlash]="data.totalDebtInCents"
                        [zxValueFlashKey]="data.accountId + ':summary-debt'"
                    >
                        {{ data.totalDebtInCents | zxMoney }}
                    </p>
                    <span class="text-body-md text-on-surface-variant">{{ debtNote() }}</span>
                </article>
                <article zxCard style="--zx-index: 1" class="zx-item-in flex flex-col gap-gutter-sm">
                    <h2 class="font-label text-label-md text-on-surface-variant">{{ texts.availableTitle }}</h2>
                    <p
                        class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-success"
                        [zxValueFlash]="data.availableCreditInCents"
                        [zxValueFlashKey]="data.accountId + ':summary-available'"
                    >
                        {{ data.availableCreditInCents ?? 0 | zxMoney }}
                    </p>
                    <span class="text-body-md text-on-surface-variant">{{ texts.limitNote(limit()) }}</span>
                </article>
                <article zxCard style="--zx-index: 2" class="zx-item-in flex flex-col gap-gutter-sm">
                    <h2 class="font-label text-label-md text-on-surface-variant">{{ texts.cutOffTitle }}</h2>
                    @if (data.nextCutOffDate; as date) {
                        <p
                            class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                            [zxValueFlash]="date"
                            [zxValueFlashKey]="data.accountId + ':summary-cutoff'"
                        >
                            {{ date | zxDate: "short" }}
                        </p>
                        @if (cutOffBadge(); as badge) {
                            <zx-badge [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                        }
                        @if (data.cutOffDay !== null) {
                            <a
                                class="inline-flex min-h-11 w-fit items-center rounded font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                [routerLink]="['/cuentas', data.accountId]"
                                data-testid="summary-cutoffs-link"
                                >{{ texts.cutoffsLink }}<span class="sr-only"> de {{ data.name }}</span></a
                            >
                        }
                    } @else {
                        <p class="font-headline text-headline-md text-on-surface-variant">{{ texts.noCutOff }}</p>
                    }
                </article>
                <article zxCard style="--zx-index: 3" class="zx-item-in flex flex-col gap-gutter-sm">
                    <h2 class="font-label text-label-md text-on-surface-variant">{{ texts.nextTitle }}</h2>
                    <p
                        class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                        [zxValueFlash]="data.nextInstallmentsTotalInCents"
                        [zxValueFlashKey]="data.accountId + ':summary-next'"
                    >
                        {{ data.nextInstallmentsTotalInCents | zxMoney }}
                    </p>
                    <span class="text-body-md text-on-surface-variant">{{
                        texts.activePlans(data.pendingInstallments.length)
                    }}</span>
                </article>
            </section>
        } @else {
            <div class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
                @for (n of placeholders; track n) {
                    <div
                        class="zx-skeleton-block h-28 rounded border border-outline-variant bg-surface-container"
                    ></div>
                }
            </div>
        }
    `,
})
export class CardSummaryComponent {
    readonly summary = input<AccountSummary | null>(null);
    readonly error = input(false);
    readonly retry = output();

    protected readonly texts = INSTALLMENT_TEXTS;
    protected readonly shared = SHARED_TEXTS;
    protected readonly placeholders = [0, 1, 2, 3];

    protected readonly debtNote = computed(() => {
        const data = this.summary();
        return data === null
            ? ""
            : INSTALLMENT_TEXTS.debtNote(
                  formatMoney(chargedDebt(data.balanceInCents)),
                  formatMoney(data.installmentDebtInCents),
              );
    });
    protected readonly limit = computed(() => formatMoney(this.summary()?.creditLimitInCents ?? 0));
    protected readonly cutOffBadge = computed<{ text: string; tone: BadgeTone; icon: string } | null>(() => {
        const days = this.summary()?.daysUntilCutOff;
        if (days === null || days === undefined) {
            return null;
        }
        const soon = days <= WARNING_DAYS;
        return {
            text: days === 0 ? INSTALLMENT_TEXTS.cutOffToday : INSTALLMENT_TEXTS.cutOffInDays(days),
            tone: soon ? "warning" : "neutral",
            icon: soon ? "schedule" : "event",
        };
    });
}
