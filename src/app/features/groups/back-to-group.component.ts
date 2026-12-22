import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { GroupPanelLink } from "./group-panel-link.service";

@Component({
    selector: "zx-back-to-group",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "block max-md:hidden" },
    template: `
        <a
            class="inline-flex min-h-10 w-fit items-center gap-gutter-xs font-label text-label-lg text-on-surface-variant transition duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            [routerLink]="panel.commands()"
            data-testid="back-to-group"
        >
            <span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
            <span>Volver al grupo</span>
        </a>
    `,
})
export class BackToGroupComponent {
    protected readonly panel = inject(GroupPanelLink);
}
