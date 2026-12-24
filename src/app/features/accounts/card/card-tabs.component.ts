import type { ElementRef } from "@angular/core";
import { ChangeDetectionStrategy, Component, input, output, viewChildren } from "@angular/core";
import { TAB_LIST, tabClass, type TabOption } from "@app/shared";

@Component({
    selector: "zx-card-tabs",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <div role="tablist" class="pt-gutter-xs md:pt-0" [class]="list" [attr.aria-label]="label()">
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

    protected readonly list = TAB_LIST;

    protected classes(option: TabOption): string {
        return tabClass(option.value === this.value());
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
