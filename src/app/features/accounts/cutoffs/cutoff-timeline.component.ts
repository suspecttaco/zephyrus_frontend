import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    buttonClasses,
    CardDirective,
    DatePipe,
    formatDate,
    formatMoney,
    MoneyPipe,
    NOW,
    ProgressBarComponent,
    TIME_ZONE,
    ValueFlashDirective,
} from "@app/shared";
import { CARD_DATE_TEXTS } from "../card-dates-texts";
import {
    canPayRow,
    cutOffBadge,
    datePairs,
    type CutoffRow,
    type CutoffRows,
    type DatePair,
    type NoCutRow,
} from "./cutoff-model";
import { CUTOFF_TEXTS } from "./cutoffs-texts";
import { PayLinkComponent } from "./pay-link.component";

const TEXT_LINK =
    "inline-flex min-h-11 items-center rounded font-label text-label-md text-primary hover:underline " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

@Component({
    selector: "zx-cutoff-timeline",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        BadgeComponent,
        CardDirective,
        DatePipe,
        MoneyPipe,
        PayLinkComponent,
        ProgressBarComponent,
        RouterLink,
        ValueFlashDirective,
    ],
    host: { class: "flex flex-col gap-gutter-lg" },
    template: `
        <section class="flex flex-col gap-gutter-md" aria-labelledby="cutoff-timeline-title">
            <h2 id="cutoff-timeline-title" class="font-title text-title-lg text-on-surface">
                {{ texts.timelineTitle }}
            </h2>
            @if (rows().timeline.length === 0) {
                <p
                    class="zx-content-in rounded border border-outline-variant bg-surface p-gutter-lg text-body-md text-on-surface-variant"
                >
                    {{ texts.noCutNone }}
                </p>
            } @else {
                <ol
                    role="list"
                    class="m-0 flex list-none flex-col gap-gutter-md p-0"
                    [attr.aria-label]="texts.timelineRegion"
                >
                    @for (row of rows().timeline; track row.id; let i = $index) {
                        <li zxCard class="zx-item-in flex flex-col gap-gutter-md" [style.--zx-index]="stagger(i)">
                            <div class="flex flex-wrap items-center justify-between gap-gutter-sm">
                                <h3 class="font-title text-title-md text-on-surface break-words">{{ row.name }}</h3>
                                @let badge = badgeOf(row);
                                <zx-badge [tone]="badge.tone" [icon]="badge.icon">{{ badge.text }}</zx-badge>
                            </div>
                            <div class="flex flex-col gap-gutter-xs font-label text-label-lg text-on-surface">
                                @if (row.paymentDueDays === null) {
                                    <span>{{ texts.cutOffLine(row.nextCutOffDate | zxDate: "medium") }}</span>
                                    <span class="flex flex-wrap items-center gap-x-gutter-sm text-on-surface-variant">
                                        {{ texts.noDeadline }}
                                        @if (canWrite()) {
                                            <a [class]="textLink" [routerLink]="['/cuentas', row.id, 'editar']"
                                                >{{ texts.configurePaymentDays
                                                }}<span class="sr-only"> de {{ row.name }}</span></a
                                            >
                                        }
                                    </span>
                                } @else {
                                    @for (pair of pairsOf(row); track pair.kind) {
                                        <span [attr.data-testid]="'cutoff-pair-' + pair.kind">
                                            {{ pairText(pair) }}
                                            @if (pair.due; as due) {
                                                <span
                                                    class="text-label-md"
                                                    [class]="
                                                        due.tone === 'error' ? 'text-error' : 'text-on-surface-variant'
                                                    "
                                                    >· {{ due.text }}</span
                                                >
                                            }
                                        </span>
                                    }
                                }
                            </div>
                            <div class="flex flex-col gap-gutter-xs">
                                @if (row.favorInCents > 0) {
                                    <p
                                        class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-success"
                                        [zxValueFlash]="row.favorInCents"
                                        [zxValueFlashKey]="row.id + ':favor'"
                                    >
                                        {{ row.favorInCents | zxMoney }}
                                    </p>
                                    <span class="text-body-md text-on-surface-variant">{{ texts.balanceInFavor }}</span>
                                } @else {
                                    <p
                                        class="w-fit rounded-sm font-headline text-headline-md tabular-nums text-on-surface"
                                        [zxValueFlash]="row.chargedInCents"
                                        [zxValueFlashKey]="row.id + ':debt'"
                                    >
                                        {{ row.chargedInCents | zxMoney }}
                                    </p>
                                    <span class="text-body-md text-on-surface-variant">{{ texts.chargedDebt }}</span>
                                }
                                <span class="text-body-md text-on-surface-variant">{{
                                    texts.installmentsAtCutOff(money(row.installmentsDueInCents))
                                }}</span>
                            </div>
                            <zx-progress-bar [label]="texts.usageLabel(row.usage)" [value]="row.usage" />
                            <div class="flex flex-wrap items-start gap-gutter-sm">
                                <a [class]="secondary" [routerLink]="['/cuentas', row.id]"
                                    >{{ texts.viewCycle }}<span class="sr-only"> de {{ row.name }}</span></a
                                >
                                @if (canWrite()) {
                                    <zx-pay-link [cardId]="row.id" [cardName]="row.name" [enabled]="canPay(row)" />
                                }
                            </div>
                        </li>
                    }
                </ol>
            }
        </section>

        @if (rows().noCut.length > 0) {
            <section class="flex flex-col gap-gutter-md" aria-labelledby="cutoff-nocut-title">
                <div class="flex flex-col gap-gutter-xs">
                    <h2 id="cutoff-nocut-title" class="font-title text-title-lg text-on-surface">
                        {{ texts.noCutTitle }}
                    </h2>
                    <p class="text-body-md text-on-surface-variant">{{ texts.noCutHint }}</p>
                </div>
                <ul role="list" class="m-0 flex list-none flex-col gap-gutter-md p-0">
                    @for (row of rows().noCut; track row.id; let i = $index) {
                        <li
                            zxCard
                            class="zx-item-in flex flex-wrap items-center justify-between gap-gutter-md"
                            [style.--zx-index]="stagger(i)"
                        >
                            <div class="flex min-w-0 flex-col gap-gutter-xs">
                                <h3 class="font-title text-title-md text-on-surface break-words">{{ row.name }}</h3>
                                <span class="font-mono text-mono-md tabular-nums text-on-surface">
                                    {{ row.chargedInCents | zxMoney }}
                                    <span class="font-label text-label-md text-on-surface-variant">{{
                                        texts.chargedDebt
                                    }}</span>
                                </span>
                            </div>
                            <div class="flex flex-wrap items-start gap-gutter-sm">
                                @if (canWrite()) {
                                    <a [class]="secondary" [routerLink]="['/cuentas', row.id, 'editar']"
                                        >{{ texts.configureCutOff }}<span class="sr-only"> de {{ row.name }}</span></a
                                    >
                                    <zx-pay-link [cardId]="row.id" [cardName]="row.name" [enabled]="canPay(row)" />
                                }
                            </div>
                        </li>
                    }
                </ul>
            </section>
        }
    `,
})
export class CutoffTimelineComponent {
    readonly rows = input.required<CutoffRows>();
    readonly canWrite = input(false);

    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly secondary = buttonClasses("secondary");
    protected readonly textLink = TEXT_LINK;

    protected badgeOf(row: CutoffRow) {
        return cutOffBadge(row.daysUntilCutOff);
    }

    protected pairsOf(row: CutoffRow): DatePair[] {
        return datePairs(row.dates);
    }

    protected pairText(pair: DatePair): string {
        const cutOff = this.day(pair.cutOff);
        const due = this.day(pair.dueDate);
        return pair.kind === "closed" ? CARD_DATE_TEXTS.closedPair(cutOff, due) : CARD_DATE_TEXTS.openPair(cutOff, due);
    }

    private day(iso: string): string {
        return formatDate(iso, { now: this.now(), timeZone: this.timeZone }, "day");
    }

    protected canPay(row: CutoffRow | NoCutRow): boolean {
        return canPayRow(row);
    }

    protected money(cents: number): string {
        return formatMoney(cents);
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }
}
