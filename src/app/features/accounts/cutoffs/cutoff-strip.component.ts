import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import {
    BadgeComponent,
    CardDirective,
    DatePipe,
    formatDate,
    MoneyPipe,
    NOW,
    TIME_ZONE,
    todayCivil,
    ValueFlashDirective,
} from "@app/shared";
import { chargedDebt, type AccountSummary } from "../account-model";
import { cardDates } from "../card-dates";
import { CARD_DATE_TEXTS } from "../card-dates-texts";
import { cutOffBadge, datePairs, type DatePair } from "./cutoff-model";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

@Component({
    selector: "zx-cutoff-strip",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, CardDirective, DatePipe, MoneyPipe, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            class="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 xl:grid-cols-4"
            [attr.aria-label]="texts.stripRegion"
        >
            <article zxCard style="--zx-index: 0" class="zx-item-in flex flex-col gap-gutter-sm">
                <h2 class="font-label text-label-md text-on-surface-variant">{{ texts.stripDebt }}</h2>
                <p
                    class="w-fit rounded-sm font-headline text-headline-md tabular-nums"
                    [class]="debt() > 0 ? 'text-error' : 'text-on-surface'"
                    [zxValueFlash]="debt()"
                    [zxValueFlashKey]="summary().accountId + ':strip-debt'"
                >
                    {{ debt() | zxMoney }}
                </p>
            </article>
            <article zxCard style="--zx-index: 1" class="zx-item-in flex flex-col gap-gutter-sm">
                <h2 class="font-label text-label-md text-on-surface-variant">{{ texts.stripNextInstallments }}</h2>
                <p
                    class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                    [zxValueFlash]="summary().nextInstallmentsTotalInCents"
                    [zxValueFlashKey]="summary().accountId + ':strip-installments'"
                >
                    {{ summary().nextInstallmentsTotalInCents | zxMoney }}
                </p>
            </article>
            <article zxCard style="--zx-index: 2" class="zx-item-in flex flex-col gap-gutter-sm">
                <h2 class="font-label text-label-md text-on-surface-variant">{{ texts.stripNextCutOff }}</h2>
                @if (summary().nextCutOffDate; as date) {
                    <p
                        class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                        [zxValueFlash]="date"
                        [zxValueFlashKey]="summary().accountId + ':strip-cutoff'"
                    >
                        {{ date | zxDate: "medium" }}
                    </p>
                    @if (cutOff(); as badge) {
                        <zx-badge [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                    }
                } @else {
                    <p class="font-headline text-headline-md text-on-surface-variant">{{ texts.stripNoCutOff }}</p>
                }
            </article>
            <article zxCard style="--zx-index: 3" class="zx-item-in flex flex-col gap-gutter-sm">
                <h2 class="font-label text-label-md text-on-surface-variant">{{ texts.stripPaymentLimit }}</h2>
                @if (pairs().length > 0) {
                    <ul role="list" class="m-0 flex list-none flex-col gap-gutter-xs p-0">
                        @for (pair of pairs(); track pair.kind; let i = $index) {
                            <li class="flex flex-col" [attr.data-testid]="'strip-pair-' + pair.kind">
                                <p
                                    class="m-0 w-fit rounded-sm font-headline tabular-nums text-on-surface"
                                    [class]="i === 0 ? 'text-title-lg' : 'text-title-md'"
                                    [zxValueFlash]="pair.dueDate"
                                    [zxValueFlashKey]="summary().accountId + ':strip-deadline:' + pair.kind"
                                >
                                    {{ pairText(pair) }}
                                </p>
                                @if (pair.due; as when) {
                                    <span
                                        class="font-label text-label-md"
                                        [class]="when.tone === 'error' ? 'text-error' : 'text-on-surface-variant'"
                                        >{{ when.text }}</span
                                    >
                                }
                            </li>
                        }
                    </ul>
                } @else {
                    <p class="font-headline text-headline-md text-on-surface-variant">{{ texts.stripNoDeadline }}</p>
                }
            </article>
        </section>
    `,
})
export class CutoffStripComponent {
    readonly summary = input.required<AccountSummary>();

    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly debt = computed(() => chargedDebt(this.summary().balanceInCents));
    protected readonly cutOff = computed(() => {
        const days = this.summary().daysUntilCutOff;
        return days === null ? null : cutOffBadge(days);
    });
    protected readonly pairs = computed(() =>
        datePairs(cardDates(this.summary(), todayCivil(this.now(), this.timeZone))),
    );

    protected pairText(pair: DatePair): string {
        const cutOff = this.day(pair.cutOff);
        const due = this.day(pair.dueDate);
        return pair.kind === "closed" ? CARD_DATE_TEXTS.closedPair(cutOff, due) : CARD_DATE_TEXTS.openPair(cutOff, due);
    }

    private day(iso: string): string {
        return formatDate(iso, { now: this.now(), timeZone: this.timeZone }, "day");
    }
}
