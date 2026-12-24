import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, computed, input, model, viewChildren } from "@angular/core";
import { TAB_LIST, tabClass } from "./tab-styles";

export interface TabOption {
    value: string;
    label: string;
    controls?: string;
    disabled?: boolean;
}

let nextId = 0;

@Component({
    selector: "zx-tabs",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <div role="tablist" [class]="list" [attr.aria-label]="label()">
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

    private readonly tabs = viewChildren<ElementRef<HTMLButtonElement>>("tab");

    protected readonly list = TAB_LIST;
    protected readonly tabStop = computed(() => {
        const enabled = this.options().filter((option) => option.disabled !== true);
        return (enabled.find((option) => option.value === this.value()) ?? enabled.at(0))?.value;
    });

    tabId(value: string): string {
        return `${this.idPrefix()}-${value}`;
    }

    protected optionClasses(option: TabOption): string {
        return tabClass(option.value === this.value());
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
