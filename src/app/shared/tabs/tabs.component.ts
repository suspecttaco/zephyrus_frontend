import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, model, viewChildren } from "@angular/core";

export interface TabOption {
    value: string;
    label: string;
    controls?: string;
    disabled?: boolean;
}

const TAB =
    "relative z-10 min-h-11 flex-1 rounded-sm px-gutter-sm py-gutter-xs sm:px-gutter-md font-label text-label-lg transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 " +
    "disabled:cursor-not-allowed disabled:opacity-60";
const BOXED_TAB =
    "min-h-11 rounded-md px-gutter-md font-label text-label-lg transition duration-state-change md:min-h-0 md:py-2 " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-60";
const SELECTED = "text-primary border border-transparent";
const IDLE = "text-on-surface-variant hover:text-on-surface border border-transparent";

let nextId = 0;

@Component({
    selector: "zx-tabs",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <div
            role="tablist"
            [class]="
                boxed()
                    ? 'grid grid-cols-2 rounded-lg border border-outline-variant bg-surface-container p-1 sm:grid-cols-4'
                    : 'relative flex gap-gutter-xs rounded border border-outline-variant bg-surface-container-low p-gutter-xs'
            "
            [attr.aria-label]="label()"
        >
            @if (selectedIndex() >= 0 && !boxed()) {
                <span
                    class="pointer-events-none absolute inset-y-gutter-xs left-gutter-xs rounded-sm border border-outline-variant bg-surface transition-transform duration-base ease-standard"
                    data-testid="tab-indicator"
                    aria-hidden="true"
                    [style.width]="indicatorWidth()"
                    [style.translate]="'calc(' + selectedIndex() * 100 + '% + ' + selectedIndex() * 4 + 'px) 0'"
                ></span>
            }
            @for (option of options(); track option.value) {
                <button
                    #tab
                    type="button"
                    role="tab"
                    [id]="tabId(option.value)"
                    [class]="optionClasses(option)"
                    [attr.aria-selected]="option.value === value() ? 'true' : 'false'"
                    [attr.aria-controls]="option.controls ?? null"
                    [tabindex]="option.value === tabStop() ? 0 : -1"
                    [disabled]="option.disabled === true"
                    (click)="select(option)"
                    (keydown)="onKeydown($event, option)"
                >
                    {{ option.label }}
                </button>
            }
        </div>
    `,
})
export class TabsComponent {
    readonly value = model("");
    readonly options = input.required<readonly TabOption[]>();
    readonly label = input.required<string>();
    readonly idPrefix = input(`zx-tab-${String(nextId++)}`);
    // Pestañas en caja de Reportes: rejilla de 2 o 4 columnas sin indicador deslizante.
    readonly boxed = input(false);

    private readonly tabs = viewChildren<ElementRef<HTMLButtonElement>>("tab");

    protected readonly selectedIndex = computed(() => this.options().findIndex((o) => o.value === this.value()));
    protected readonly indicatorWidth = computed(() => {
        const count = this.options().length;
        return `calc((100% - ${String((count + 1) * 4)}px) / ${String(count)})`;
    });
    protected readonly tabStop = computed(() => {
        const enabled = this.options().filter((option) => option.disabled !== true);
        return (enabled.find((option) => option.value === this.value()) ?? enabled.at(0))?.value;
    });

    tabId(value: string): string {
        return `${this.idPrefix()}-${value}`;
    }

    protected optionClasses(option: TabOption): string {
        const selected = option.value === this.value();
        if (this.boxed()) {
            return `${BOXED_TAB} ${selected ? "bg-surface text-on-surface shadow-sm" : "text-on-surface-variant hover:text-on-surface"}`;
        }
        return `${TAB} ${selected ? SELECTED : IDLE}`;
    }

    protected select(option: TabOption): void {
        if (option.disabled !== true) {
            this.value.set(option.value);
        }
    }

    protected onKeydown(event: KeyboardEvent, current: TabOption): void {
        const all = this.options();
        const start = all.indexOf(current);
        let candidates: number[];
        if (event.key === "ArrowRight") {
            candidates = all.map((_, offset) => (start + offset + 1) % all.length);
        } else if (event.key === "ArrowLeft") {
            candidates = all.map((_, offset) => (start - offset - 1 + all.length * 2) % all.length);
        } else if (event.key === "Home") {
            candidates = all.map((_, index) => index);
        } else if (event.key === "End") {
            candidates = all.map((_, index) => all.length - 1 - index);
        } else {
            return;
        }
        event.preventDefault();
        const target = candidates.find((index) => all[index].disabled !== true);
        if (target !== undefined) {
            this.value.set(all[target].value);
            this.tabs()[target].nativeElement.focus();
        }
    }
}
