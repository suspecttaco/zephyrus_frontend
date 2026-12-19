import { ChangeDetectionStrategy, Component, input, signal } from "@angular/core";

@Component({
    selector: "zx-disclosure",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block", "[class.basis-full]": "open()" },
    template: `
        <details class="group" (toggle)="onToggle($event)">
            <summary
                class="inline-flex min-h-11 cursor-pointer list-none items-center gap-gutter-xs rounded font-label text-label-md text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden"
            >
                <span>{{ label() }}</span>
                <span
                    class="material-symbols-outlined text-title-md transition-transform duration-state-change group-open:rotate-180 motion-reduce:transition-none"
                    aria-hidden="true"
                    >expand_more</span
                >
            </summary>
            <div class="zx-details-body pb-gutter-sm">
                <ng-content />
            </div>
        </details>
    `,
})
export class DisclosureComponent {
    readonly label = input.required<string>();

    protected readonly open = signal(false);

    protected onToggle(event: Event): void {
        this.open.set((event.target as HTMLDetailsElement).open);
    }
}
