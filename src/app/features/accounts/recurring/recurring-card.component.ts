import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DatePipe, modalLink, MoneyPipe, NOW, TIME_ZONE, todayCivil } from "@app/shared";
import { injectIsPhone } from "../../../shared/layout/phone-query";
import { injectPersonalCategories } from "@app/core/categories";
import { describeSchedule, frequencyIcon, type RecurringPayment } from "./recurring-model";
import { RecurringPayments } from "./recurring-payments.service";
import { RECURRING_TEXTS } from "./recurring-texts";
import { dueChip } from "./recurring-view";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const LINK = `inline-flex min-h-11 items-center rounded font-label text-label-lg text-primary underline-offset-2 hover:underline ${FOCUS}`;
const REMOVE = `inline-flex min-h-11 items-center rounded font-label text-label-lg text-error underline-offset-2 hover:underline ${FOCUS}`;
const PRIMARY = `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-primary px-3 font-label text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95 active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`;
const SECONDARY = `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-surface-container px-3 font-label text-label-lg text-on-surface transition-colors duration-state-change hover:bg-surface-container-high active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`;
const QUIET = `inline-flex min-h-11 items-center rounded px-2 text-label-lg font-medium text-on-surface-variant hover:text-on-surface ${FOCUS}`;
const QUIET_REMOVE = `inline-flex min-h-11 items-center rounded px-2 text-label-lg font-medium text-error ${FOCUS}`;
const DELAY =
    "inline-flex items-center gap-gutter-xs rounded-full bg-surface-container px-gutter-sm py-gutter-xs font-label text-label-md tabular-nums text-on-surface-variant";

@Component({
    selector: "zx-recurring-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, MoneyPipe, RouterLink],
    host: { class: "block" },
    template: `
        @if (phone()) {
            <article
                class="flex flex-col gap-3.5 rounded-lg border border-outline-variant bg-surface p-4 shadow-sm"
                data-testid="recurring-card"
            >
                <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                            <h3 class="font-headline text-title-lg text-on-surface">{{ payment().name }}</h3>
                            @if (due(); as when) {
                                <span [class]="when.classes">{{ when.text }}</span>
                            }
                        </div>
                        <p class="mt-0.5 text-body-md text-on-surface-variant">{{ schedule() }}</p>
                    </div>
                    <span class="whitespace-nowrap font-mono text-title-lg tabular-nums text-on-surface">{{
                        payment().amountInCents | zxMoney
                    }}</span>
                </div>
                <div
                    class="flex flex-col gap-1.5 rounded-md border border-outline-variant/70 bg-surface-container-low p-3 text-body-md"
                >
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-on-surface-variant">{{ texts.accountAndCategory }}</span>
                        <span class="text-right font-medium text-on-surface">{{ placement() }}</span>
                    </div>
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-on-surface-variant">{{ texts.nextDue }}</span>
                        <span class="font-medium text-on-surface">{{ payment().nextDueDate | zxDate: "medium" }}</span>
                    </div>
                    @if (payment().processingDays > 0) {
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-on-surface-variant">{{ texts.posting }}</span>
                            <span class="text-on-surface-variant">{{
                                texts.processingDelay(payment().processingDays)
                            }}</span>
                        </div>
                    }
                </div>
                <div class="grid grid-cols-2 gap-2 pt-0.5">
                    @if (canWrite()) {
                        <a
                            [class]="primary"
                            [routerLink]="confirmLink()"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            data-testid="card-confirm"
                        >
                            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">check_circle</span>
                            <span
                                >{{ texts.confirm }}<span class="sr-only"> {{ payment().name }}</span></span
                            >
                        </a>
                    }
                    <a
                        [class]="secondary"
                        [class.col-span-2]="!canWrite()"
                        [routerLink]="detailLink()"
                        data-testid="card-detail"
                    >
                        <span
                            >{{ texts.viewDetail }}<span class="sr-only"> {{ payment().name }}</span></span
                        >
                        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_right</span>
                    </a>
                </div>
                @if (canWrite()) {
                    <div class="flex items-center justify-end gap-4 border-t border-outline-variant/60 pt-1">
                        <a
                            [class]="quiet"
                            [routerLink]="editLink()"
                            [relativeTo]="null"
                            queryParamsHandling="preserve"
                            data-testid="card-edit"
                            >{{ texts.edit }}<span class="sr-only"> {{ payment().name }}</span></a
                        >
                        <button
                            type="button"
                            [class]="quietRemove"
                            [attr.aria-busy]="removing() ? 'true' : null"
                            data-testid="card-remove"
                            (click)="remove()"
                        >
                            {{ texts.remove }}<span class="sr-only"> {{ payment().name }}</span>
                        </button>
                    </div>
                }
            </article>
        } @else {
            <article
                class="flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg sm:p-gutter-xl"
                data-testid="recurring-card"
            >
                <div class="flex items-start justify-between gap-gutter-md">
                    <div class="flex min-w-0 items-start gap-gutter-md">
                        <span
                            class="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-outline-variant bg-surface-container text-primary"
                            aria-hidden="true"
                        >
                            <span class="material-symbols-outlined text-[20px]">{{ icon() }}</span>
                        </span>
                        <div class="flex min-w-0 flex-col gap-gutter-xs">
                            <h3 class="truncate font-headline text-title-lg text-on-surface">{{ payment().name }}</h3>
                            <p class="font-body text-body-md text-on-surface-variant tabular-nums">{{ schedule() }}</p>
                            <p class="font-label text-label-md text-on-surface-variant">{{ placement() }}</p>
                        </div>
                    </div>
                    <span class="shrink-0 font-mono text-headline-md tabular-nums text-on-surface">{{
                        payment().amountInCents | zxMoney
                    }}</span>
                </div>
                <div class="flex flex-wrap items-center gap-gutter-sm">
                    <span class="font-body text-body-md text-on-surface-variant tabular-nums"
                        >{{ texts.nextDue }}: {{ payment().nextDueDate | zxDate: "medium" }}</span
                    >
                    @if (due(); as when) {
                        <span [class]="when.classes">{{ when.text }}</span>
                    }
                    @if (payment().processingDays > 0) {
                        <span [class]="delay">
                            <span class="material-symbols-outlined text-[14px]" aria-hidden="true">schedule</span>
                            {{ texts.processingDelay(payment().processingDays) }}
                        </span>
                    }
                </div>
                <div
                    class="flex flex-wrap items-center justify-between gap-gutter-md border-t border-outline-variant pt-gutter-sm"
                >
                    <div class="flex flex-wrap items-center gap-gutter-md">
                        <a [class]="link" [routerLink]="detailLink()" data-testid="card-detail"
                            >{{ texts.viewDetail }}<span class="sr-only"> {{ payment().name }}</span></a
                        >
                        @if (canWrite()) {
                            <a
                                [class]="link"
                                [routerLink]="confirmLink()"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                data-testid="card-confirm"
                                >{{ texts.confirm }}<span class="sr-only"> {{ payment().name }}</span></a
                            >
                            <a
                                [class]="link"
                                [routerLink]="editLink()"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                data-testid="card-edit"
                                >{{ texts.edit }}<span class="sr-only"> {{ payment().name }}</span></a
                            >
                        }
                    </div>
                    @if (canWrite()) {
                        <button
                            type="button"
                            [class]="removeClass"
                            [attr.aria-busy]="removing() ? 'true' : null"
                            data-testid="card-remove"
                            (click)="remove()"
                        >
                            {{ texts.remove }}<span class="sr-only"> {{ payment().name }}</span>
                        </button>
                    }
                </div>
            </article>
        }
    `,
})
export class RecurringCardComponent {
    private readonly payments = inject(RecurringPayments);
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly payment = input.required<RecurringPayment>();
    readonly accountName = input.required<string>();
    readonly canWrite = input(false);

    protected readonly phone = injectIsPhone();
    protected readonly texts = RECURRING_TEXTS;
    protected readonly link = LINK;
    protected readonly removeClass = REMOVE;
    protected readonly primary = PRIMARY;
    protected readonly secondary = SECONDARY;
    protected readonly quiet = QUIET;
    protected readonly quietRemove = QUIET_REMOVE;
    protected readonly delay = DELAY;
    protected readonly removing = signal(false);
    protected readonly icon = computed(() => frequencyIcon(this.payment().frequency));
    protected readonly schedule = computed(() => describeSchedule(this.payment()));
    private readonly categories = injectPersonalCategories("row");
    protected readonly placement = computed(() => {
        const category = this.categories.nameOf(this.payment().category);
        return category === null ? this.accountName() : `${this.accountName()} · ${category}`;
    });
    protected readonly due = computed(() =>
        dueChip(this.payment().nextDueDate, todayCivil(this.now(), this.timeZone), this.phone()),
    );
    protected readonly detailLink = computed(() => ["/pagos-recurrentes", this.payment().id]);
    protected readonly editLink = computed(() => modalLink("pago-recurrente", this.payment().id, "editar"));
    protected readonly confirmLink = computed(() =>
        modalLink("pago-recurrente", this.payment().id, "confirmar", { ocurrencia: this.payment().nextDueDate }),
    );

    protected async remove(): Promise<void> {
        if (this.removing()) {
            return;
        }
        this.removing.set(true);
        try {
            await this.payments.remove(this.payment());
        } finally {
            this.removing.set(false);
        }
    }
}
