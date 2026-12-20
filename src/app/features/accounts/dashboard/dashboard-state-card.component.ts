import { ChangeDetectionStrategy, Component, input } from "@angular/core";

@Component({
    selector: "zx-dashboard-state-card",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "flex flex-1 items-center justify-center py-gutter-lg" },
    template: `
        <section
            class="zx-content-in flex w-full max-w-lg flex-col items-center gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-lg text-center md:p-gutter-xl"
            [attr.aria-labelledby]="headingId()"
        >
            <span
                class="flex h-12 w-12 items-center justify-center rounded-full"
                [class]="
                    tone() === 'error'
                        ? 'bg-error-container text-on-error-container'
                        : 'bg-primary-container text-on-primary-container'
                "
                aria-hidden="true"
            >
                <span class="material-symbols-outlined text-title-lg">{{ icon() }}</span>
            </span>
            <div class="flex flex-col gap-gutter-xs">
                <h2 [id]="headingId()" class="m-0 font-headline text-headline-md text-on-surface text-balance">
                    {{ title() }}
                </h2>
                <p class="m-0 font-body text-body-md text-on-surface-variant text-pretty">{{ message() }}</p>
            </div>
            <ng-content />
        </section>
    `,
})
export class DashboardStateCardComponent {
    readonly tone = input<"empty" | "error">("empty");
    readonly icon = input.required<string>();
    readonly title = input.required<string>();
    readonly message = input.required<string>();
    readonly headingId = input("dash-state-title");
}
