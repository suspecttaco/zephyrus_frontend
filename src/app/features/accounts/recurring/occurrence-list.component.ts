import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DatePipe, MoneyPipe, NOW, TIME_ZONE, todayCivil } from "@app/shared";
import { injectIsPhone } from "../../../shared/layout/phone-query";
import type { Account } from "../account-model";
import { monthLabel } from "../dashboard/dashboard-model";
import { injectPersonalCategories } from "@app/core/categories";
import {
    groupByDay,
    groupByMonth,
    isConfirmable,
    nameOfAccount,
    rowBadges,
    type Occurrence,
    type RecurringPayment,
} from "./recurring-model";
import { RECURRING_TEXTS } from "./recurring-texts";
import { confirmModalLink, dueChip, statusClasses } from "./recurring-view";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const CONFIRM = `inline-flex min-h-11 items-center rounded font-label text-label-lg text-primary underline-offset-2 hover:underline ${FOCUS}`;
const NAME_LINK = `font-headline text-title-lg text-primary underline-offset-2 hover:underline ${FOCUS}`;
const CARD = "flex flex-col gap-gutter-sm rounded-lg border border-outline-variant bg-surface p-gutter-lg";
const PHONE_CONFIRM = `inline-flex min-h-11 shrink-0 items-center rounded-md bg-primary px-4 text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95 ${FOCUS}`;

const PHONE_BADGE_BASE = "whitespace-nowrap rounded-full px-2.5 py-0.5 text-label-md";
const PHONE_BADGES = {
    today: `${PHONE_BADGE_BASE} bg-secondary-container text-on-secondary-container`,
    success: `${PHONE_BADGE_BASE} bg-success-container text-on-success-container`,
    error: `${PHONE_BADGE_BASE} bg-error-container text-on-error-container`,
} as const;

@Component({
    selector: "zx-occurrence-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe, MoneyPipe, RouterLink],
    host: { class: "flex flex-col" },
    template: `
        @if (phone() && grouping() === "month") {
            <ul role="list" class="m-0 flex list-none flex-col gap-2.5 p-0">
                @for (item of items(); track item.paymentId + item.date; let i = $index) {
                    <li
                        class="zx-item-in flex items-center justify-between gap-3 rounded-lg border bg-surface p-4"
                        [class]="highlighted(item) ? 'border-secondary/40 shadow-sm' : 'border-outline-variant'"
                        [style.--zx-index]="stagger(i)"
                        data-testid="occurrence-row"
                    >
                        <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-2">
                                <p class="m-0 text-title-md text-on-surface">{{ monthTitle(item.date) }}</p>
                                @for (badge of phoneBadges(item); track badge.text) {
                                    <span [class]="badge.classes">{{ badge.text }}</span>
                                }
                            </div>
                            <p class="m-0 mt-0.5 text-body-md text-on-surface-variant">
                                @if (relativeText(item); as when) {
                                    {{ when }} ·
                                }
                                <span class="whitespace-nowrap font-mono tabular-nums" [class]="amountTone(item)">{{
                                    item.amountInCents | zxMoney
                                }}</span>
                            </p>
                        </div>
                        @if (canWrite() && confirmable(item)) {
                            <a
                                [class]="phoneConfirm"
                                [routerLink]="confirmLink(item)"
                                [relativeTo]="null"
                                queryParamsHandling="preserve"
                                >{{ texts.confirm }}<span class="sr-only"> {{ item.name }}</span></a
                            >
                        } @else if (canWrite() && item.status !== "CONFIRMED") {
                            <span
                                class="shrink-0 whitespace-nowrap rounded-full bg-surface-container px-3 py-1 text-label-md font-medium text-on-surface-variant"
                                >{{ texts.notYet }}</span
                            >
                        }
                    </li>
                }
            </ul>
        } @else {
            <div class="flex flex-col" [class]="grouping() === 'month' ? 'gap-gutter-md' : 'gap-gutter-lg'">
                @for (group of groups(); track group.date; let g = $index) {
                    <section class="flex flex-col gap-gutter-xs">
                        <h3
                            [id]="headingId(group.date)"
                            class="font-label text-label-lg text-on-surface-variant first-letter:uppercase"
                            data-testid="day-heading"
                        >
                            @if (grouping() === "month") {
                                {{ monthTitle(group.date) }}
                            } @else {
                                @if (group.today) {
                                    {{ texts.today }} ·
                                }
                                {{ group.date | zxDate: "long" }}
                            }
                        </h3>
                        <ul
                            role="list"
                            class="m-0 flex list-none flex-col gap-gutter-sm p-0"
                            [attr.aria-labelledby]="headingId(group.date)"
                        >
                            @for (item of group.items; track item.paymentId + item.date; let i = $index) {
                                <li class="zx-item-in" [style.--zx-index]="stagger(g + i)" data-testid="occurrence-row">
                                    <article [class]="card">
                                        <div class="flex items-start justify-between gap-gutter-md">
                                            <div class="flex min-w-0 flex-col gap-gutter-xs">
                                                @if (linked()) {
                                                    <a
                                                        [class]="nameLink"
                                                        [routerLink]="['/pagos-recurrentes', item.paymentId]"
                                                        >{{ item.name }}</a
                                                    >
                                                } @else {
                                                    <span class="font-headline text-title-lg text-on-surface">{{
                                                        item.name
                                                    }}</span>
                                                }
                                                <p class="m-0 font-label text-label-md text-on-surface-variant">
                                                    {{ placement(item) }}
                                                </p>
                                            </div>
                                            <span
                                                class="shrink-0 font-mono tabular-nums text-on-surface"
                                                [class]="grouping() === 'day' ? 'text-headline-md' : 'text-title-lg'"
                                                >{{ item.amountInCents | zxMoney }}</span
                                            >
                                        </div>
                                        <div class="flex flex-wrap items-center gap-gutter-sm">
                                            @for (badge of badgesOf(item); track badge.text) {
                                                <span [class]="badge.classes">
                                                    @if (badge.icon; as icon) {
                                                        <span
                                                            class="material-symbols-outlined text-[14px]"
                                                            aria-hidden="true"
                                                            >{{ icon }}</span
                                                        >
                                                    }
                                                    {{ badge.text }}
                                                </span>
                                            }
                                            @if (relative(item); as when) {
                                                <span [class]="when.classes">{{ when.text }}</span>
                                            }
                                        </div>
                                        @if (canWrite() && confirmable(item)) {
                                            <div class="pt-gutter-xs">
                                                <a
                                                    [class]="confirm"
                                                    [routerLink]="confirmLink(item)"
                                                    [relativeTo]="null"
                                                    queryParamsHandling="preserve"
                                                    >{{ texts.confirm }}<span class="sr-only"> {{ item.name }}</span></a
                                                >
                                            </div>
                                        } @else if (canWrite() && item.status !== "CONFIRMED") {
                                            <span class="font-label text-label-md text-on-surface-variant">{{
                                                texts.notYet
                                            }}</span>
                                        }
                                    </article>
                                </li>
                            }
                        </ul>
                    </section>
                }
            </div>
        }
    `,
})
export class OccurrenceListComponent {
    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    readonly items = input.required<readonly Occurrence[]>();
    readonly payments = input<ReadonlyMap<string, RecurringPayment> | null>(null);
    readonly accounts = input<ReadonlyMap<string, Account> | null>(null);
    readonly canWrite = input(false);
    readonly linked = input(true);
    readonly grouping = input<"day" | "month">("day");

    protected readonly phone = injectIsPhone();
    protected readonly texts = RECURRING_TEXTS;
    protected readonly card = CARD;
    protected readonly confirm = CONFIRM;
    protected readonly nameLink = NAME_LINK;
    protected readonly phoneConfirm = PHONE_CONFIRM;

    protected readonly today = computed(() => todayCivil(this.now(), this.timeZone));
    protected readonly groups = computed(() =>
        this.grouping() === "month" ? groupByMonth(this.items()) : groupByDay(this.items(), this.today()),
    );

    private readonly categories = injectPersonalCategories("row");

    protected monthTitle(date: string): string {
        return monthLabel(date.slice(0, 7));
    }

    protected headingId(date: string): string {
        return `occurrence-day-${date}`;
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }

    protected placement(item: Occurrence): string {
        const account = nameOfAccount(this.accounts(), item.accountId);
        const category = this.categories.nameOf(item.category);
        return category === null ? account : `${account} · ${category}`;
    }

    protected badgesOf(item: Occurrence) {
        return rowBadges(item, { now: this.now(), timeZone: this.timeZone }).map((badge) => ({
            text: badge.text,
            icon: badge.icon,
            classes: statusClasses(badge.tone),
        }));
    }

    protected phoneBadges(item: Occurrence) {
        if (item.status === "CONFIRMED") {
            return [{ text: RECURRING_TEXTS.statusConfirmed, classes: PHONE_BADGES.success }];
        }
        if (item.status === "OVERDUE") {
            return [{ text: RECURRING_TEXTS.statusOverdue, classes: PHONE_BADGES.error }];
        }
        return this.highlighted(item) ? [{ text: RECURRING_TEXTS.statusUpcoming, classes: PHONE_BADGES.today }] : [];
    }

    protected relative(item: Occurrence) {
        return item.status === "CONFIRMED" ? null : dueChip(item.date, this.today(), false);
    }

    protected relativeText(item: Occurrence): string | null {
        return item.status === "CONFIRMED" ? null : (dueChip(item.date, this.today(), true)?.text ?? null);
    }
    protected highlighted(item: Occurrence): boolean {
        return item.status !== "CONFIRMED" && item.date <= this.today();
    }

    protected amountTone(item: Occurrence): string {
        return this.highlighted(item) ? "font-semibold text-on-surface" : "";
    }

    protected confirmLink(item: Occurrence) {
        return confirmModalLink(item.paymentId, item.date);
    }

    protected confirmable(item: Occurrence): boolean {
        const next = this.payments()?.get(item.paymentId)?.nextDueDate;
        return next === undefined ? item.status === "OVERDUE" : isConfirmable(item, next);
    }
}
