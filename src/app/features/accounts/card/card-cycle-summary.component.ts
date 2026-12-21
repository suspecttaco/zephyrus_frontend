import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, inject, input, output, viewChild } from "@angular/core";
import { formatDate, formatMoney, MoneyPipe, NOW, TIME_ZONE, ValueFlashDirective } from "@app/shared";
import { cycleNav, cycleStatusMeta, type StatementCycleView } from "../cutoffs/cutoff-model";
import { CUTOFF_TEXTS } from "../cutoffs/cutoffs-texts";
import { CARD_TEXTS } from "./card-texts";

const NAV_BUTTON =
    "inline-flex min-h-11 flex-1 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full border border-outline-variant bg-surface px-gutter-md " +
    "font-label text-label-md text-on-surface transition-colors duration-state-change md:flex-none md:hover:bg-surface-container " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " +
    "aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-surface";
const BOX = "flex h-full flex-col gap-gutter-xs rounded-md p-gutter-md";
const VALUE =
    "w-fit rounded-sm font-mono text-title-lg tabular-nums whitespace-nowrap md:whitespace-normal md:text-headline-md";

@Component({
    selector: "zx-card-cycle-summary",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MoneyPipe, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section
            class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:p-gutter-xl"
            aria-labelledby="cycle-title"
        >
            <div
                class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-gutter-sm md:col-start-1 md:row-start-1 md:grid-cols-[auto_minmax(0,1fr)] md:gap-y-gutter-xs"
            >
                <h2
                    #title
                    id="cycle-title"
                    tabindex="-1"
                    class="col-start-1 row-start-1 font-headline text-title-lg text-on-surface tabular-nums focus:outline-none"
                >
                    <span class="max-md:hidden">{{ range() }}</span><span class="md:hidden">{{ rangeCompact() }}</span>
                </h2>
                @for (key of [view().cycle.status]; track key) {
                    <span
                        class="zx-content-in col-start-2 row-span-2 row-start-1 inline-flex h-fit w-fit shrink-0 items-center self-center justify-self-start max-md:justify-self-end gap-gutter-xs rounded-full px-gutter-sm py-gutter-xs font-label text-label-sm md:row-span-1"
                        [class]="statusClasses()"
                        data-testid="cycle-status"
                    >
                        <span class="material-symbols-outlined text-[14px] max-md:hidden" aria-hidden="true">{{
                            status().icon
                        }}</span>
                        {{ status().label }}
                    </span>
                }
                <span
                    class="col-start-1 row-start-2 font-label text-label-md text-on-surface-variant tabular-nums md:col-span-2"
                    data-testid="cycle-line"
                >
                    <span class="max-md:hidden">{{ line() }}</span><span class="md:hidden">{{ lineCompact() }}</span>
                </span>
            </div>

            <div
                class="grid grid-cols-2 items-stretch gap-gutter-sm md:col-span-2 md:row-start-2 md:gap-gutter-md lg:grid-cols-4"
                role="group"
                [attr.aria-label]="texts.totalsRegion"
            >
                <div [class]="box + ' border border-outline-variant bg-surface-container-low'">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.totalCharges }}</span>
                    <span
                        [class]="value + ' text-on-surface'"
                        data-testid="total-charges"
                        [zxValueFlash]="view().totals.chargesInCents"
                        [zxValueFlashKey]="view().accountId + ':cycle-charges'"
                        >{{ view().totals.chargesInCents | zxMoney }}</span
                    >
                    <span class="font-label text-label-sm text-on-surface-variant md:tabular-nums">{{
                        texts.movementsCount(view().totals.chargesCount)
                    }}</span>
                </div>
                <div [class]="box + ' border border-outline-variant bg-surface-container-low max-md:hidden'">
                    <span class="font-label text-label-md text-on-surface-variant">{{ cardTexts.totalProjected }}</span>
                    <span
                        [class]="value + ' text-on-surface'"
                        data-testid="total-projected"
                        [zxValueFlash]="view().totals.projectedInCents"
                        [zxValueFlashKey]="view().accountId + ':cycle-projected'"
                        >{{ view().totals.projectedInCents | zxMoney }}</span
                    >
                    <span class="font-label text-label-sm text-on-surface-variant tabular-nums">{{
                        texts.elementsCount(view().totals.projectedCount)
                    }}</span>
                </div>
                <div [class]="box + ' border border-primary bg-primary-container/30'">
                    <span class="font-label text-label-md text-primary">{{ texts.totalCycle }}</span>
                    <span
                        [class]="value + ' text-primary'"
                        data-testid="total-cycle"
                        [zxValueFlash]="view().totals.cycleTotalInCents"
                        [zxValueFlashKey]="view().accountId + ':cycle-total'"
                        >{{ view().totals.cycleTotalInCents | zxMoney }}</span
                    >
                    <span class="font-label text-label-sm text-on-surface-variant"
                        ><span class="max-md:hidden">{{ texts.totalCycleNote }}</span
                        ><span class="md:hidden">{{ cardTexts.projectedCompact(projected()) }}</span></span
                    >
                </div>
                <div [class]="box + ' border border-outline-variant bg-surface-container-low max-md:hidden'">
                    <span class="font-label text-label-md text-on-surface-variant">{{ texts.totalCredits }}</span>
                    <span
                        [class]="value + ' text-on-surface'"
                        data-testid="total-credits"
                        [zxValueFlash]="view().totals.creditsInCents"
                        [zxValueFlashKey]="view().accountId + ':cycle-credits'"
                        >{{ view().totals.creditsInCents | zxMoney }}</span
                    >
                    <span class="font-label text-label-sm text-on-surface-variant tabular-nums">{{
                        cardTexts.creditsNote(view().totals.creditsCount)
                    }}</span>
                </div>
            </div>

            <div
                class="flex items-center justify-between gap-gutter-sm md:col-start-2 md:row-start-1 md:shrink-0 md:justify-start md:gap-gutter-xs"
                role="group"
                [attr.aria-label]="texts.cycleNavLabel"
            >
                <button
                    type="button"
                    [class]="navClasses"
                    data-testid="previous-cycle"
                    [attr.aria-disabled]="nav().previous === null ? 'true' : null"
                    [attr.aria-label]="nav().previous === null ? null : previousName()"
                    (click)="go(nav().previous)"
                >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_left</span>
                    <span class="max-md:hidden">{{ texts.previousCycle }}</span><span class="md:hidden">{{
                        cardTexts.previousCompact
                    }}</span>
                </button>
                <button
                    type="button"
                    [class]="navClasses"
                    data-testid="next-cycle"
                    [attr.aria-disabled]="nav().next === null ? 'true' : null"
                    [attr.aria-label]="nav().next === null ? null : nextName()"
                    (click)="go(nav().next)"
                >
                    <span class="max-md:hidden">{{ texts.nextCycle }}</span><span class="md:hidden">{{
                        cardTexts.nextCompact
                    }}</span>
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_right</span>
                </button>
            </div>
            <p class="sr-only" aria-live="polite">{{ texts.cycleAnnounce(range()) }}</p>
        </section>
    `,
})
export class CardCycleSummaryComponent {
    readonly view = input.required<StatementCycleView>();
    readonly navigate = output<string | null>();

    private readonly title = viewChild<ElementRef<HTMLElement>>("title");
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly cardTexts = CARD_TEXTS;
    protected readonly navClasses = NAV_BUTTON;
    protected readonly box = BOX;
    protected readonly value = VALUE;
    protected readonly nav = computed(() => cycleNav(this.view()));
    protected readonly status = computed(() => cycleStatusMeta(this.view().cycle.status));
    protected readonly statusClasses = computed(() => {
        const status = this.view().cycle.status;
        if (status === "CURRENT") {
            return "bg-primary-container text-on-primary-container md:bg-primary/10 md:text-primary";
        }
        return status === "FUTURE"
            ? "bg-warning-container text-on-warning-container"
            : "bg-surface-container text-on-surface-variant";
    });
    protected readonly projected = computed(() => formatMoney(this.view().totals.projectedInCents));
    protected readonly range = computed(() => {
        const { startDate, endDate } = this.view().cycle;
        return CUTOFF_TEXTS.cycleRange(this.date(startDate, "medium"), this.date(endDate, "medium"));
    });
    // El móvil escribe el año una sola vez cuando el ciclo no cruza de año.
    protected readonly rangeCompact = computed(() => {
        const { startDate, endDate } = this.view().cycle;
        const sameYear = startDate.slice(0, 4) === endDate.slice(0, 4);
        return CARD_TEXTS.cycleRangeCompact(
            this.date(startDate, sameYear ? "day" : "medium"),
            this.date(endDate, "medium"),
        );
    });
    protected readonly line = computed(() => {
        const { cutOffDate, paymentDueDate } = this.view().cycle;
        return CARD_TEXTS.cycleLine(
            this.date(cutOffDate, "medium"),
            paymentDueDate === null ? null : this.date(paymentDueDate, "medium"),
        );
    });
    protected readonly lineCompact = computed(() => {
        const { cutOffDate, paymentDueDate } = this.view().cycle;
        return CARD_TEXTS.cycleLineCompact(
            this.date(cutOffDate, "day"),
            paymentDueDate === null ? null : this.date(paymentDueDate, "day"),
        );
    });
    protected readonly previousName = computed(() =>
        CUTOFF_TEXTS.previousCycleOf(this.date(this.nav().previous ?? "", "medium")),
    );
    protected readonly nextName = computed(() => CUTOFF_TEXTS.nextCycleOf(this.date(this.nav().next ?? "", "medium")));

    focusTitle(): void {
        this.title()?.nativeElement.focus();
    }

    protected go(target: string | null): void {
        if (target !== null) {
            this.navigate.emit(target);
        }
    }

    private date(value: string, style: "day" | "medium"): string {
        return value === "" ? "" : formatDate(value, { now: this.now(), timeZone: this.timeZone }, style);
    }
}
