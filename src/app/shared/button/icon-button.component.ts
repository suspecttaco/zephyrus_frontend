import { ChangeDetectionStrategy, Component, input } from "@angular/core";

@Component({
    // El selector de atributo conserva el elemento nativo, igual que button[zxButton].
    // eslint-disable-next-line @angular-eslint/component-selector
    selector: "button[zxIconButton]",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        "[attr.aria-label]": "label()",
        class:
            "relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded border border-outline-variant bg-surface text-on-surface " +
            "hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " +
            "transition-colors duration-state-change active:scale-[0.98] motion-reduce:active:scale-100",
    },
    template: `<ng-content />`,
})
export class IconButtonComponent {
    readonly label = input.required<string>();
}
