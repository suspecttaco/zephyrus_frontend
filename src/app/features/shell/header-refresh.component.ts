import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { HeaderRefresh } from "@app/shared";

@Component({
    selector: "zx-header-refresh",
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: "inline-flex shrink-0" },
    template: `
        @if (refresh.available()) {
            <button
                type="button"
                class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface-variant transition-colors duration-state-change hover:bg-surface-container hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.98] motion-reduce:active:scale-100 zx-content-in"
                data-testid="header-refresh"
                [attr.aria-label]="refresh.label()"
                [attr.aria-disabled]="refresh.busy() ? 'true' : null"
                [attr.aria-busy]="refresh.busy() ? 'true' : null"
                (click)="refresh.run()"
            >
                <span
                    class="material-symbols-outlined text-title-lg"
                    [class]="refresh.busy() ? 'animate-spin motion-reduce:animate-none' : ''"
                    aria-hidden="true"
                    >refresh</span
                >
            </button>
        }
    `,
})
export class HeaderRefreshComponent {
    protected readonly refresh = inject(HeaderRefresh);
}
