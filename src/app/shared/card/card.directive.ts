import { Directive, computed, input } from "@angular/core";

const CARD = "bg-surface border border-outline-variant rounded";
const PADDING = { default: "p-gutter-lg", compact: "p-gutter-md" } as const;
const INTERACTIVE =
    "hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change";

@Directive({
    selector: "[zxCard]",
    host: { "[class]": "classes()" },
})
export class CardDirective {
    readonly interactive = input(false);
    readonly density = input<keyof typeof PADDING>("default");

    protected readonly classes = computed(() => {
        const base = `${CARD} ${PADDING[this.density()]}`;
        return this.interactive() ? `${base} ${INTERACTIVE}` : base;
    });
}
