import { Directive, computed, input } from "@angular/core";

const CARD = "bg-surface border border-outline-variant rounded p-gutter-lg";
const INTERACTIVE =
    "hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change";

@Directive({
    selector: "[zxCard]",
    host: { "[class]": "classes()" },
})
export class CardDirective {
    readonly interactive = input(false);

    protected readonly classes = computed(() => (this.interactive() ? `${CARD} ${INTERACTIVE}` : CARD));
}
