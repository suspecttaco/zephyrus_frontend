import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, inject, input, output, viewChild } from "@angular/core";
import { BadgeComponent, buttonClasses, CardDirective, DatePipe, formatDate, NOW, TIME_ZONE } from "@app/shared";
import { cycleNav, cycleStatusMeta, type StatementCycleView } from "./cutoff-model";
import { CUTOFF_TEXTS } from "./cutoffs-texts";

const NAV_BUTTON =
    "min-h-11 inline-flex items-center justify-center gap-gutter-xs rounded border border-outline-variant bg-surface px-gutter-md " +
    "font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container-low " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 " +
    "aria-disabled:cursor-not-allowed aria-disabled:bg-surface-container aria-disabled:text-on-surface-variant aria-disabled:active:scale-100";

@Component({
    selector: "zx-cycle-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, CardDirective, DatePipe],
    host: { class: "block" },
    template: `
        <section zxCard class="flex flex-col gap-gutter-md" aria-labelledby="cycle-title">
            <div class="flex flex-wrap items-start justify-between gap-gutter-sm">
                <div class="flex min-w-0 flex-col gap-gutter-xs">
                    <h2
                        #title
                        id="cycle-title"
                        tabindex="-1"
                        class="font-headline text-title-lg text-on-surface focus:outline-none"
                    >
                        {{ range() }}
                    </h2>
                    <p class="font-label text-label-lg text-on-surface">
                        {{ texts.cycleCutOff(view().cycle.cutOffDate | zxDate: "medium") }}
                    </p>
                    <p class="font-label text-label-md text-on-surface-variant">
                        @if (view().cycle.paymentDueDate; as due) {
                            {{ texts.paymentDeadline(due | zxDate: "medium") }}
                        } @else {
                            {{ texts.noDeadline }}
                        }
                    </p>
                </div>
                @for (key of [view().cycle.status]; track key) {
                    <zx-badge [tone]="status().tone" [icon]="status().icon">{{ status().label }}</zx-badge>
                }
            </div>
            <div class="flex flex-col gap-gutter-sm" role="group" [attr.aria-label]="texts.cycleNavLabel">
                <div class="grid grid-cols-2 gap-gutter-sm">
                    <button
                        type="button"
                        [class]="navClasses"
                        data-testid="previous-cycle"
                        [attr.aria-disabled]="nav().previous === null ? 'true' : null"
                        [attr.aria-label]="nav().previous === null ? null : previousName()"
                        (click)="go(nav().previous)"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">chevron_left</span>
                        {{ texts.previousCycle }}
                    </button>
                    <button
                        type="button"
                        [class]="navClasses"
                        data-testid="next-cycle"
                        [attr.aria-disabled]="nav().next === null ? 'true' : null"
                        [attr.aria-label]="nav().next === null ? null : nextName()"
                        (click)="go(nav().next)"
                    >
                        {{ texts.nextCycle }}
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">chevron_right</span>
                    </button>
                </div>
                @if (nav().previous === null) {
                    <p class="zx-content-in font-label text-label-md text-on-surface-variant">
                        {{ texts.previousLimit }}
                    </p>
                }
                @if (nav().next === null) {
                    <p class="zx-content-in font-label text-label-md text-on-surface-variant">{{ texts.nextLimit }}</p>
                }
                @if (view().cycle.status !== "CURRENT") {
                    <button
                        type="button"
                        [class]="secondaryClasses"
                        data-testid="current-cycle"
                        (click)="navigate.emit(null)"
                    >
                        <span class="material-symbols-outlined text-title-md" aria-hidden="true">today</span>
                        {{ texts.currentCycle }}
                    </button>
                }
            </div>
            <p class="sr-only" aria-live="polite">{{ texts.cycleAnnounce(range()) }}</p>
        </section>
    `,
})
export class CycleCardComponent {
    readonly view = input.required<StatementCycleView>();
    readonly navigate = output<string | null>();

    private readonly title = viewChild<ElementRef<HTMLElement>>("title");
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = CUTOFF_TEXTS;
    protected readonly navClasses = NAV_BUTTON;
    protected readonly secondaryClasses = buttonClasses("secondary");
    protected readonly nav = computed(() => cycleNav(this.view()));
    protected readonly status = computed(() => cycleStatusMeta(this.view().cycle.status));
    protected readonly range = computed(() => {
        const { startDate, endDate } = this.view().cycle;
        return CUTOFF_TEXTS.cycleRange(this.medium(startDate), this.medium(endDate));
    });
    protected readonly previousName = computed(() =>
        CUTOFF_TEXTS.previousCycleOf(this.medium(this.nav().previous ?? "")),
    );
    protected readonly nextName = computed(() => CUTOFF_TEXTS.nextCycleOf(this.medium(this.nav().next ?? "")));

    focusTitle(): void {
        this.title()?.nativeElement.focus();
    }

    protected go(target: string | null): void {
        if (target !== null) {
            this.navigate.emit(target);
        }
    }

    private medium(date: string): string {
        return date === "" ? "" : formatDate(date, { now: this.now(), timeZone: this.timeZone }, "medium");
    }
}
