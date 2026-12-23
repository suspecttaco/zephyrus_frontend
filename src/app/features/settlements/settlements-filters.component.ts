import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, input, output, viewChildren } from "@angular/core";
import type { ListView, Participation } from "./settlements-params";
import { SETTLEMENT_TEXTS } from "./settlements-texts";

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const TAB = `min-h-11 rounded-full px-gutter-md font-label text-label-md transition-colors duration-state-change md:min-h-0 md:py-1.5 ${FOCUS}`;
const TAB_ACTIVE = "bg-surface text-on-surface shadow-sm";
const TAB_IDLE = "text-on-surface-variant hover:text-on-surface";
const CHIP = `min-h-11 shrink-0 whitespace-nowrap rounded-full px-gutter-md font-label text-label-md transition-colors duration-state-change md:min-h-0 md:py-1.5 ${FOCUS}`;
const CHIP_ACTIVE = "bg-primary text-on-primary";
const CHIP_IDLE = "border border-outline-variant bg-surface text-on-surface hover:bg-surface-container";

interface Option<T extends string> {
    value: T;
    label: string;
}

@Component({
    selector: "zx-settlements-filters",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-col gap-gutter-md" },
    template: `
        <div
            class="grid grid-cols-2 rounded-full border border-outline-variant bg-surface-container p-1"
            role="tablist"
            [attr.aria-label]="texts.tabsLabel"
        >
            @for (option of views; track option.value) {
                <button
                    #tab
                    type="button"
                    role="tab"
                    [id]="tabPrefix + '-' + option.value"
                    [class]="tabClasses(option.value)"
                    [attr.aria-selected]="option.value === view() ? 'true' : 'false'"
                    [attr.aria-controls]="panelId()"
                    [tabindex]="option.value === view() ? 0 : -1"
                    [attr.data-testid]="'view-' + option.value"
                    (click)="viewChange.emit(option.value)"
                    (keydown)="onTabKey($event, option.value)"
                >
                    {{ option.label }}
                </button>
            }
        </div>
        <div
            class="no-scrollbar flex items-center gap-gutter-xs overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0"
            role="group"
            [attr.aria-label]="texts.filterLabel"
        >
            @for (option of participations; track option.value) {
                <button
                    #chip
                    type="button"
                    [class]="chipClasses(option.value)"
                    [attr.aria-pressed]="option.value === participation() ? 'true' : 'false'"
                    [attr.data-testid]="'participation-' + option.value"
                    (click)="participationChange.emit(option.value)"
                    (keydown)="onChipKey($event, option.value)"
                >
                    {{ option.label }}
                </button>
            }
        </div>
    `,
})
export class SettlementsFiltersComponent {
    readonly view = input.required<ListView>();
    readonly participation = input.required<Participation>();
    readonly panelId = input.required<string>();
    readonly viewChange = output<ListView>();
    readonly participationChange = output<Participation>();

    private readonly tabs = viewChildren<ElementRef<HTMLButtonElement>>("tab");
    private readonly chips = viewChildren<ElementRef<HTMLButtonElement>>("chip");

    protected readonly texts = SETTLEMENT_TEXTS;
    protected readonly tabPrefix = "settlements-tab";
    protected readonly views: readonly Option<ListView>[] = [
        { value: "pendientes", label: SETTLEMENT_TEXTS.tabPending },
        { value: "cerradas", label: SETTLEMENT_TEXTS.tabClosed },
    ];
    protected readonly participations: readonly Option<Participation>[] = [
        { value: "todas", label: SETTLEMENT_TEXTS.filterAll },
        { value: "pago", label: SETTLEMENT_TEXTS.filterPaying },
        { value: "cobro", label: SETTLEMENT_TEXTS.filterCollecting },
    ];

    protected tabClasses(value: ListView): string {
        return `${TAB} ${value === this.view() ? TAB_ACTIVE : TAB_IDLE}`;
    }

    protected chipClasses(value: Participation): string {
        return `${CHIP} ${value === this.participation() ? CHIP_ACTIVE : CHIP_IDLE}`;
    }

    // Las pestañas activan al moverse con las flechas (patrón de pestañas con activación automática).
    protected onTabKey(event: KeyboardEvent, current: ListView): void {
        const start = this.views.findIndex((option) => option.value === current);
        const last = this.views.length - 1;
        const next =
            event.key === "ArrowRight"
                ? (start + 1) % this.views.length
                : event.key === "ArrowLeft"
                  ? (start + last) % this.views.length
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? last
                      : null;
        if (next === null) {
            return;
        }
        event.preventDefault();
        this.viewChange.emit(this.views[next].value);
        this.tabs()[next].nativeElement.focus();
    }

    protected onChipKey(event: KeyboardEvent, current: Participation): void {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) {
            return;
        }
        event.preventDefault();
        const count = this.participations.length;
        const index = this.participations.findIndex((option) => option.value === current);
        this.chips()[(index + step + count) % count].nativeElement.focus();
    }
}
