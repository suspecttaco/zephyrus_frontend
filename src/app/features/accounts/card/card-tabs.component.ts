import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, input, output, viewChildren } from "@angular/core";
import type { TabOption } from "@app/shared";

const TAB =
    "min-h-11 whitespace-nowrap rounded-full px-gutter-md font-label text-label-md transition-colors duration-state-change " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " +
    "md:min-h-0 md:rounded-none md:border-b-2 md:py-gutter-sm md:text-label-lg";
const SELECTED = "bg-primary text-on-primary md:border-primary md:bg-transparent md:text-primary";
const IDLE =
    "border border-outline-variant bg-surface text-on-surface-variant md:border-0 md:border-b-2 md:border-transparent " +
    "md:bg-transparent md:hover:text-on-surface";

@Component({
    selector: "zx-card-tabs",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <div
            role="tablist"
            class="flex items-center gap-gutter-xs overflow-x-auto pt-gutter-xs md:border-b md:border-outline-variant md:pt-0"
            [attr.aria-label]="label()"
        >
            @for (option of options(); track option.value) {
                <button
                    #tab
                    type="button"
                    role="tab"
                    [id]="idPrefix() + '-' + option.value"
                    [class]="classes(option)"
                    [attr.aria-selected]="option.value === value() ? 'true' : 'false'"
                    [attr.aria-controls]="option.controls ?? null"
                    [tabindex]="option.value === value() ? 0 : -1"
                    (click)="valueChange.emit(option.value)"
                    (keydown)="onKeydown($event, option)"
                >
                    {{ option.label }}
                </button>
            }
        </div>
    `,
})
export class CardTabsComponent {
    readonly options = input.required<readonly TabOption[]>();
    readonly value = input.required<string>();
    readonly label = input.required<string>();
    readonly idPrefix = input("card-tab");
    readonly valueChange = output<string>();

    private readonly tabs = viewChildren<ElementRef<HTMLButtonElement>>("tab");

    protected classes(option: TabOption): string {
        return `${TAB} ${option.value === this.value() ? SELECTED : IDLE}`;
    }

    protected onKeydown(event: KeyboardEvent, current: TabOption): void {
        const all = this.options();
        const start = all.indexOf(current);
        let target: number;
        if (event.key === "ArrowRight") {
            target = (start + 1) % all.length;
        } else if (event.key === "ArrowLeft") {
            target = (start - 1 + all.length) % all.length;
        } else if (event.key === "Home") {
            target = 0;
        } else if (event.key === "End") {
            target = all.length - 1;
        } else {
            return;
        }
        event.preventDefault();
        this.valueChange.emit(all[target].value);
        this.tabs()[target].nativeElement.focus();
    }
}
