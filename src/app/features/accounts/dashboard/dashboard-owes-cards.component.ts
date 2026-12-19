import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    BadgeComponent,
    formatDate,
    MoneyPipe,
    NOW,
    TIME_ZONE,
    ValueFlashDirective,
    type BadgeTone,
} from "@app/shared";
import { CARD_DATE_TEXTS } from "../card-dates-texts";
import { describeDue } from "./dashboard-model";
import type { CardMonthRow } from "./owes-month";
import { DASHBOARD_TEXTS } from "./dashboard-texts";

const TONES: Record<"neutral" | "warning" | "error", BadgeTone> = {
    neutral: "neutral",
    warning: "warning",
    error: "error",
};

@Component({
    selector: "zx-dashboard-owes-cards",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [BadgeComponent, MoneyPipe, RouterLink, ValueFlashDirective],
    host: { class: "block" },
    template: `
        <section class="flex flex-col" aria-labelledby="dash-owes-cards-title" data-testid="owes-cards">
            <div class="flex items-baseline justify-between gap-gutter-sm">
                <h3 id="dash-owes-cards-title" class="font-label text-label-lg text-on-surface-variant">
                    {{ texts.owesMonthCards }}
                </h3>
                <span
                    class="w-fit rounded-sm font-mono text-mono-md tabular-nums"
                    [zxValueFlash]="subtotal()"
                    zxValueFlashKey="owes:cards"
                    data-testid="owes-cards-subtotal"
                    >{{ subtotal() | zxMoney }}</span
                >
            </div>
            @if (rows().length > 0) {
                <ul role="list" class="m-0 flex list-none flex-col divide-y divide-outline-variant p-0">
                    @for (row of rows(); track row.accountId; let i = $index) {
                        <li class="zx-item-in flex flex-col py-gutter-xs" [style.--zx-index]="stagger(i)">
                            <div class="flex items-start justify-between gap-gutter-sm">
                                <a
                                    class="inline-flex min-h-11 min-w-0 items-center rounded font-title text-title-md text-primary break-words hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    [routerLink]="['/cortes', row.accountId]"
                                    data-testid="owes-card-link"
                                    >{{ row.name }}</a
                                >
                                <span
                                    class="w-fit shrink-0 rounded-sm pt-gutter-sm text-right font-mono text-mono-md tabular-nums"
                                    [zxValueFlash]="row.amountInCents"
                                    [zxValueFlashKey]="'owes:card:' + row.accountId"
                                    data-testid="owes-card-amount"
                                    >{{ row.amountInCents | zxMoney }}</span
                                >
                            </div>
                            <div
                                class="-mt-gutter-sm flex flex-wrap items-center gap-x-gutter-sm gap-y-gutter-xs pb-gutter-xs font-label text-label-md text-on-surface-variant"
                            >
                                <span data-testid="owes-card-dates">{{ label(row) }}</span>
                                @if (due(row); as when) {
                                    <zx-badge
                                        [tone]="tones[when.tone]"
                                        [icon]="when.tone === 'warning' ? 'notifications_active' : 'event'"
                                        >{{ when.text }}</zx-badge
                                    >
                                }
                            </div>
                        </li>
                    }
                </ul>
            }
            @if (outside() > 0) {
                <a
                    class="inline-flex min-h-11 w-fit items-center rounded font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    routerLink="/cuentas"
                    data-testid="owes-outside-month"
                    >{{ texts.outsideMonth(outside()) }}</a
                >
            }
        </section>
    `,
})
export class DashboardOwesCardsComponent {
    readonly rows = input.required<readonly CardMonthRow[]>();
    readonly subtotal = input.required<number>();
    readonly outside = input(0);

    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly tones = TONES;

    protected label(row: CardMonthRow): string {
        const { pending, open } = row.dates;
        if (row.state === "closed" && pending) {
            return CARD_DATE_TEXTS.closedPair(this.day(pending.statementCutOff), this.day(pending.dueDate));
        }
        if (row.state === "open" && open) {
            return CARD_DATE_TEXTS.openPair(this.day(open.cutOff), this.day(open.dueDate));
        }
        return CARD_DATE_TEXTS.noDeadline;
    }

    protected due(row: CardMonthRow) {
        return row.days === null ? null : describeDue(row.days);
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }

    private day(iso: string): string {
        return formatDate(iso, { now: this.now(), timeZone: this.timeZone }, "day");
    }
}
