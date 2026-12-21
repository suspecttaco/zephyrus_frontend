import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    linkedSignal,
    output,
    signal,
    type AnimationCallbackEvent,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    DatePipe,
    leavePane,
    MoneyPipe,
    NOW,
    paneClass,
    TIME_ZONE,
    todayCivil,
    type BadgeTone,
} from "@app/shared";
import type { Account } from "../account-model";
import { monthLabel } from "../dashboard/dashboard-model";
import { CATEGORY_LABELS } from "../movements/movement-model";
import { PostingFixComponent } from "./posting-fix.component";
import {
    canViewCycle,
    dueView,
    groupByDay,
    groupByMonth,
    isConfirmable,
    nameOfAccount,
    rowBadges,
    type Occurrence,
    type RecurringPayment,
} from "./recurring-model";
import type { ConfirmOrigin } from "./recurring-params";
import { RECURRING_TEXTS } from "./recurring-texts";

@Component({
    selector: "zx-occurrence-list",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, DatePipe, MoneyPipe, PostingFixComponent, RouterLink],
    host: { class: "flex flex-col gap-gutter-md" },
    template: `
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
                    class="m-0 flex list-none flex-col divide-y divide-outline-variant rounded border border-outline-variant bg-surface p-0"
                    [attr.aria-labelledby]="headingId(group.date)"
                >
                    @for (item of group.items; track item.paymentId + item.date; let i = $index) {
                        <li
                            class="zx-item-in flex flex-col gap-gutter-sm p-gutter-md"
                            [style.--zx-index]="stagger(g + i)"
                            data-testid="occurrence-row"
                        >
                            <div class="flex items-start justify-between gap-gutter-md">
                                <div class="flex min-w-0 flex-1 flex-col gap-gutter-xs">
                                    @if (linked()) {
                                        <a
                                            class="inline-flex min-h-11 w-fit items-center rounded font-title text-title-md text-primary break-words hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            [routerLink]="['/pagos-recurrentes', item.paymentId]"
                                            >{{ item.name }}</a
                                        >
                                    } @else {
                                        <span class="font-title text-title-md text-on-surface break-words">{{
                                            item.name
                                        }}</span>
                                    }
                                    <span class="font-label text-label-md text-on-surface-variant">
                                        {{ accountName(item) }}
                                        @if (categoryOf(item); as category) {
                                            · {{ category }}
                                        }
                                    </span>
                                    <span class="flex flex-wrap items-center gap-gutter-xs">
                                        @for (badge of badgesOf(item); track badge.text) {
                                            <zx-badge [tone]="badge.tone" [icon]="badge.icon">{{
                                                badge.text
                                            }}</zx-badge>
                                        }
                                        @if (relative(item); as when) {
                                            <zx-badge [tone]="tones[when.tone]">{{ when.text }}</zx-badge>
                                        }
                                    </span>
                                </div>
                                <span class="shrink-0 text-right font-mono text-mono-md tabular-nums text-on-surface">{{
                                    item.amountInCents | zxMoney
                                }}</span>
                            </div>
                            <div class="flex flex-wrap items-center gap-gutter-sm">
                                @if (canWrite() && confirmable(item)) {
                                    <a
                                        class="inline-flex min-h-11 items-center rounded px-gutter-xs font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                        [routerLink]="['/pagos-recurrentes', item.paymentId, 'confirmar']"
                                        [queryParams]="{ ocurrencia: item.date, origen: origin() }"
                                        >{{ texts.confirm }}<span class="sr-only"> {{ item.name }}</span></a
                                    >
                                } @else if (canWrite() && item.status !== "CONFIRMED") {
                                    <span class="font-label text-label-md text-on-surface-variant">{{
                                        texts.notYet
                                    }}</span>
                                }
                                @if (item.status === "CONFIRMED") {
                                    @if (cycleLink(item); as corte) {
                                        <a
                                            class="inline-flex min-h-11 items-center rounded px-gutter-xs font-label text-label-lg text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                            [routerLink]="['/cuentas', item.accountId]"
                                            [queryParams]="{ corte: corte }"
                                            >{{ texts.viewCycle }}<span class="sr-only"> {{ item.name }}</span></a
                                        >
                                    }
                                    @if (canWrite() && item.movementId !== null) {
                                        <button
                                            type="button"
                                            class="inline-flex min-h-11 items-center rounded px-gutter-xs font-label text-label-lg text-primary transition-colors duration-state-change hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100"
                                            [attr.aria-expanded]="fixing() === keyOf(item) ? 'true' : 'false'"
                                            (click)="toggleFix(item)"
                                        >
                                            {{ texts.fixPosting }}<span class="sr-only"> {{ item.name }}</span>
                                        </button>
                                    }
                                }
                            </div>
                            <div class="grid empty:hidden">
                                @if (fixing() === keyOf(item) && item.movementId !== null && item.posting !== null) {
                                    <div [class]="panelClass" (animate.leave)="leaveBackward($event)">
                                        <div class="min-h-0">
                                            <zx-posting-fix
                                                [paymentId]="item.paymentId"
                                                [date]="item.date"
                                                [accountId]="item.accountId"
                                                [movementId]="item.movementId"
                                                [paidDate]="item.posting.paidDate"
                                                [postedDate]="item.posting.postedDate"
                                                (saved)="onSaved($event)"
                                                (closed)="fixing.set(null)"
                                                (gone)="onGone()"
                                            />
                                        </div>
                                    </div>
                                }
                            </div>
                        </li>
                    }
                </ul>
            </section>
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
    readonly origin = input<ConfirmOrigin>("calendario");
    readonly linked = input(true);
    readonly grouping = input<"day" | "month">("day");
    readonly refresh = output();

    protected readonly texts = RECURRING_TEXTS;
    protected readonly panelClass = paneClass("forward");
    protected readonly fixing = signal<string | null>(null);
    private readonly local = linkedSignal<readonly Occurrence[]>(() => this.items());

    protected readonly today = computed(() => todayCivil(this.now(), this.timeZone));
    protected readonly groups = computed(() =>
        this.grouping() === "month" ? groupByMonth(this.local()) : groupByDay(this.local(), this.today()),
    );
    protected readonly tones: Record<"neutral" | "warning" | "error", BadgeTone> = {
        neutral: "neutral",
        warning: "warning",
        error: "error",
    };

    protected monthTitle(date: string): string {
        return monthLabel(date.slice(0, 7));
    }

    protected headingId(date: string): string {
        return `occurrence-day-${date}`;
    }

    protected keyOf(item: Occurrence): string {
        return `${item.paymentId}:${item.date}`;
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }

    protected accountName(item: Occurrence): string {
        return nameOfAccount(this.accounts(), item.accountId);
    }

    protected categoryOf(item: Occurrence): string | null {
        return item.category === null ? null : CATEGORY_LABELS[item.category];
    }

    protected badgesOf(item: Occurrence) {
        return rowBadges(item, { now: this.now(), timeZone: this.timeZone });
    }

    protected relative(item: Occurrence) {
        return item.status === "CONFIRMED" ? null : dueView(item.date, this.today());
    }

    protected confirmable(item: Occurrence): boolean {
        const next = this.payments()?.get(item.paymentId)?.nextDueDate;
        return next === undefined ? item.status === "OVERDUE" : isConfirmable(item, next);
    }

    protected cycleLink(item: Occurrence): string | null {
        return canViewCycle(item.posting) ? (item.posting?.statement?.cutOffDate ?? null) : null;
    }

    protected toggleFix(item: Occurrence): void {
        const key = this.keyOf(item);
        this.fixing.update((current) => (current === key ? null : key));
    }

    protected leaveBackward(event: AnimationCallbackEvent): void {
        leavePane(event, "backward");
    }

    protected onSaved(occurrence: Occurrence): void {
        this.local.update((items) =>
            items.map((item) =>
                item.paymentId === occurrence.paymentId && item.date === occurrence.date ? occurrence : item,
            ),
        );
        this.fixing.set(null);
    }

    protected onGone(): void {
        this.fixing.set(null);
        this.refresh.emit();
    }
}
