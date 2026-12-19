import { ChangeDetectionStrategy, Component, input } from "@angular/core";

@Component({
    selector: "zx-page-header",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "block" },
    template: `
        <header class="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
            <div class="flex min-w-0 flex-col gap-gutter-xs">
                <h1
                    class="font-headline text-headline-md lg:text-headline-lg text-on-surface text-balance [overflow-wrap:anywhere]"
                >
                    {{ title() }}
                </h1>
                @if (subtitle(); as text) {
                    <p class="text-body-md text-on-surface-variant [overflow-wrap:anywhere]">
                        {{ text }}<ng-content select="[zxPageMeta]" />
                    </p>
                }
            </div>
            <div class="flex flex-wrap items-center gap-gutter-sm empty:hidden">
                <ng-content select="[zxPageActions]" />
            </div>
        </header>
    `,
})
export class PageHeaderComponent {
    readonly title = input.required<string>();
    readonly subtitle = input<string>();
}
