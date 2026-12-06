import { ChangeDetectionStrategy, Component, input } from "@angular/core";

@Component({
    selector: "zx-empty-state",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: {
        class: "zx-content-in mx-auto flex w-full max-w-sm flex-col items-center gap-gutter-md bg-surface border border-outline-variant rounded p-gutter-xl text-center",
    },
    template: `
        <span
            class="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container-low text-primary"
            aria-hidden="true"
        >
            <span class="material-symbols-outlined text-title-lg">{{ icon() }}</span>
        </span>
        <div class="flex flex-col gap-gutter-xs">
            <h2 class="font-title text-title-lg text-on-surface">{{ title() }}</h2>
            <p class="text-body-md text-on-surface-variant">{{ message() }}</p>
        </div>
        <ng-content />
    `,
})
export class EmptyStateComponent {
    readonly icon = input.required<string>();
    readonly title = input.required<string>();
    readonly message = input.required<string>();
}
