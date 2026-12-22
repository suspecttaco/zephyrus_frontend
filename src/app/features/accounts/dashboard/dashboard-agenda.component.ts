import { NgTemplateOutlet } from "@angular/common";
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    output,
    type AnimationCallbackEvent,
} from "@angular/core";
import { RouterLink } from "@angular/router";
import {
    AlertComponent,
    BadgeComponent,
    DatePipe,
    DisclosureComponent,
    formatDate,
    leaveItem,
    MoneyPipe,
    NOW,
    TIME_ZONE,
    type ChipOption,
} from "@app/shared";
import { buildAgenda, type AgendaRow, type CutoffAmount } from "./agenda-model";
import { DashboardSegmentedComponent } from "./dashboard-segmented.component";
import { WINDOW_DAYS, type DashboardSummary, type WindowDays } from "./dashboard-model";
import {
    BLOCK,
    BLOCK_TITLE,
    DIVIDED_LIST,
    NOTICE_BADGE,
    PILL_ROW_FILLED,
    PILL_ROW_OUTLINED,
    TEXT_LINK,
} from "./dashboard-styles";
import { DASHBOARD_TEXTS } from "./dashboard-texts";
import { splitUpcoming } from "./owes-month";

const OPTIONS: ChipOption[] = WINDOW_DAYS.map((days) => ({
    value: String(days),
    label: DASHBOARD_TEXTS.upcomingDays(days),
}));

@Component({
    selector: "zx-dashboard-agenda",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AlertComponent,
        BadgeComponent,
        DatePipe,
        DashboardSegmentedComponent,
        DisclosureComponent,
        MoneyPipe,
        NgTemplateOutlet,
        RouterLink,
    ],
    host: { class: "block" },
    template: `
        <section [class]="block" aria-labelledby="dash-agenda-title">
            <div
                class="flex flex-col gap-gutter-sm md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-3"
            >
                <div class="flex w-full min-w-0 flex-col gap-gutter-xs md:w-auto">
                    <div class="flex items-center justify-between gap-gutter-sm md:justify-start md:gap-2.5">
                        <h2 id="dash-agenda-title" [class]="title">{{ texts.agendaTitle }}</h2>
                        @if (agenda().noticeCount > 0) {
                            <span [class]="noticeBadge + ' shrink-0'" data-testid="agenda-notices">{{
                                texts.agendaNotices(agenda().noticeCount)
                            }}</span>
                        }
                    </div>
                    <p
                        class="m-0 hidden font-label text-label-md font-normal text-on-surface-variant md:mt-0.5 md:block md:text-xs"
                    >
                        {{ texts.agendaSubtitle }}
                    </p>
                </div>
                <zx-dashboard-segmented
                    [label]="texts.agendaWindow"
                    [options]="options"
                    [value]="selected()"
                    (valueChange)="daysChanged.emit(toDays($event))"
                />
            </div>
            @for (notice of agenda().notices; track notice.id) {
                <zx-alert
                    class="zx-item-in"
                    [variant]="notice.variant"
                    (animate.leave)="leave($event)"
                    [attr.data-testid]="'agenda-notice-' + notice.id"
                >
                    {{ notice.text }}
                </zx-alert>
            }
            @for (key of [days()]; track key) {
                <div class="zx-content-in flex flex-col gap-gutter-xs">
                    @if (agenda().rows.length === 0) {
                        <p class="m-0 font-label text-label-md text-on-surface-variant" data-testid="agenda-empty">
                            {{ texts.upcomingEmpty(days()) }}
                        </p>
                    } @else {
                        <ul role="list" [class]="list" data-testid="upcoming-list">
                            @for (row of split().shown; track row.key; let i = $index) {
                                <ng-container [ngTemplateOutlet]="line" [ngTemplateOutletContext]="{ row, i }" />
                            }
                        </ul>
                        @if (split().rest.length > 0) {
                            <zx-disclosure [label]="texts.seeMore(split().rest.length)">
                                <ul role="list" [class]="list" data-testid="upcoming-rest">
                                    @for (row of split().rest; track row.key) {
                                        <ng-container
                                            [ngTemplateOutlet]="line"
                                            [ngTemplateOutletContext]="{ row, i: 0 }"
                                        />
                                    }
                                </ul>
                            </zx-disclosure>
                        }
                    }
                    @if (agenda().incomplete) {
                        <p
                            class="m-0 font-label text-label-md text-on-surface-variant"
                            data-testid="upcoming-truncated"
                        >
                            {{ texts.upcomingTruncated }}
                        </p>
                    }
                </div>
            }
        </section>

        <ng-template #line let-row="row" let-i="i">
            <li
                class="zx-item-in flex items-center justify-between gap-gutter-sm py-gutter-sm md:gap-gutter-md"
                [style.--zx-index]="stagger(i)"
                [attr.data-kind]="row.kind"
            >
                <div class="flex min-w-0 flex-col md:flex-row md:items-center md:gap-3">
                    <span
                        class="font-label text-label-sm uppercase md:w-14 md:shrink-0 md:text-xs md:font-semibold"
                        [class]="whenTone(row)"
                        data-testid="agenda-when"
                        >{{ when(row) }}
                        @if (whenIsDate(row)) {
                            {{ row.dueDate | zxDate: "short" }}
                        }
                    </span>
                    <div class="flex min-w-0 flex-col">
                        <span class="font-title text-title-md text-on-surface break-words md:text-sm md:font-semibold">
                            <span class="sr-only">{{ kindLabel(row) }}: </span>
                            @if (row.kind === "RECURRING_PAYMENT" && row.urgent) {
                                <span class="md:hidden">{{ texts.agendaPaymentPrefix }}</span>
                            }
                            @if (row.link; as link) {
                                <a
                                    class="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                                    [routerLink]="link"
                                    >{{ row.title }}</a
                                >
                            } @else {
                                {{ row.title }}
                            }
                        </span>
                        <span
                            class="flex flex-wrap items-center gap-x-gutter-sm gap-y-gutter-xs font-body text-body-md text-on-surface-variant md:text-xs"
                        >
                            @if (supportLine(row); as text) {
                                <span class="break-words">{{ text }}</span>
                            }
                            @if (row.due; as due) {
                                @if (due.tone !== "neutral" && !isNear(row)) {
                                    <zx-badge [tone]="due.tone">{{ due.text }}</zx-badge>
                                }
                            } @else if (row.kind !== "CUTOFF") {
                                <zx-badge icon="all_inclusive">{{ texts.noDeadline }}</zx-badge>
                            }
                        </span>
                    </div>
                </div>
                <div
                    class="flex shrink-0 flex-col items-end gap-gutter-xs md:ml-auto md:flex-row md:items-center md:gap-3"
                >
                    @if (row.amountInCents !== null) {
                        <span class="flex flex-col items-end">
                            <span
                                class="font-mono text-mono-md tabular-nums whitespace-nowrap md:text-sm md:font-medium"
                                data-testid="agenda-amount"
                                >{{ row.amountInCents | zxMoney }}</span
                            >
                            @if (row.estimated) {
                                <span class="font-label text-label-sm text-on-surface-variant">
                                    <span data-testid="agenda-estimated">{{ texts.agendaEstimated }}</span>
                                    <span class="sr-only">{{ texts.agendaEstimatedAria }}</span>
                                </span>
                            }
                        </span>
                    }
                    @if (row.action; as action) {
                        <a
                            [class]="actionClass(action.emphasis)"
                            [routerLink]="action.commands"
                            [relativeTo]="null"
                            [queryParams]="action.queryParams"
                            [queryParamsHandling]="action.queryParams ? '' : 'preserve'"
                            data-testid="agenda-action"
                            >{{ action.label }}<span class="sr-only"> {{ action.context }}</span></a
                        >
                    }
                </div>
            </li>
        </ng-template>
    `,
})
export class DashboardAgendaComponent {
    readonly summary = input.required<DashboardSummary>();
    readonly days = input.required<WindowDays>();
    readonly canWrite = input(false);
    readonly amounts = input<ReadonlyMap<string, CutoffAmount>>(new Map());
    readonly daysChanged = output<WindowDays>();

    private readonly now = inject(NOW);
    private readonly timeZone = inject(TIME_ZONE);

    protected readonly texts = DASHBOARD_TEXTS;
    protected readonly options = OPTIONS;
    protected readonly block = BLOCK;
    protected readonly title = BLOCK_TITLE;
    protected readonly list = DIVIDED_LIST;
    protected readonly noticeBadge = NOTICE_BADGE;
    protected readonly selected = computed(() => String(this.days()));
    protected readonly agenda = computed(() =>
        buildAgenda(
            this.summary(),
            this.days(),
            this.canWrite(),
            (iso) => formatDate(iso, { now: this.now(), timeZone: this.timeZone }, "day"),
            this.amounts(),
        ),
    );
    protected readonly split = computed(() => splitUpcoming(this.agenda().rows));

    protected when(row: AgendaRow): string {
        if (row.dueDate === null) {
            return "";
        }
        if (row.days === 0) {
            return DASHBOARD_TEXTS.dueToday;
        }
        return row.days === 1 ? DASHBOARD_TEXTS.dueTomorrow : "";
    }

    // En móvil solo «Hoy» y lo vencido van en naranja; desde 768 px se resalta todo lo urgente.
    protected whenTone(row: AgendaRow): string {
        const phone = row.overdue || row.days === 0 ? "text-secondary" : "text-on-surface-variant";
        const desktop = row.urgent ? "md:text-warning" : "md:text-on-surface-variant";
        return `${phone} ${desktop}`;
    }

    // El mockup escribe el apoyo y el plazo neutro en una sola línea: «Visa Oro · En 4 días».
    protected supportLine(row: AgendaRow): string | null {
        const dueToday = row.days === 0 && row.kind !== "CUTOFF" ? this.texts.agendaDueToday : null;
        const parts = [row.support, row.due?.tone === "neutral" ? row.due.text : dueToday].filter(
            (part): part is string => part !== null && part !== "",
        );
        return parts.length > 0 ? parts.join(" · ") : null;
    }

    protected whenIsDate(row: AgendaRow): boolean {
        return row.dueDate !== null && row.days !== 0 && row.days !== 1;
    }

    // «Hoy» y «Mañana» ya van en la columna de la fecha; repetirlos en una insignia no suma.
    protected isNear(row: AgendaRow): boolean {
        return row.days === 0 || row.days === 1;
    }

    protected kindLabel(row: AgendaRow): string {
        return row.kind === "CUTOFF" ? DASHBOARD_TEXTS.agendaCutoffKind : DASHBOARD_TEXTS.kinds[row.kind];
    }

    protected actionClass(emphasis: "primary" | "secondary" | "link"): string {
        if (emphasis === "link") {
            return TEXT_LINK;
        }
        // El mockup móvil solo ofrece «Confirmar» en el pago urgente; el resto se abre desde su enlace.
        return emphasis === "primary" ? PILL_ROW_FILLED : `${PILL_ROW_OUTLINED} max-md:hidden`;
    }

    protected toDays(value: string): WindowDays {
        return WINDOW_DAYS.find((days) => String(days) === value) ?? this.days();
    }

    protected stagger(index: number): number {
        return Math.min(index, 6);
    }

    protected leave(event: AnimationCallbackEvent): void {
        leaveItem(event);
    }
}
