import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";

// Enlace a un diálogo de alta que, con el tope alcanzado, pasa a ser un botón inactivo que sigue recibiendo foco.
@Component({
    selector: "zx-create-link",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [NgTemplateOutlet, RouterLink],
    host: { class: "contents" },
    template: `
        @if (blockedBy(); as reason) {
            <button
                type="button"
                [class]="linkClass() + ' zx-limit-blocked'"
                aria-disabled="true"
                [attr.aria-describedby]="reason"
                [attr.data-testid]="testId()"
            >
                <ng-container [ngTemplateOutlet]="body" />
            </button>
        } @else {
            <a
                [class]="linkClass()"
                [routerLink]="link()"
                [relativeTo]="null"
                queryParamsHandling="preserve"
                [attr.data-testid]="testId()"
            >
                <ng-container [ngTemplateOutlet]="body" />
            </a>
        }
        <ng-template #body><ng-content /></ng-template>
    `,
})
export class CreateLinkComponent {
    readonly link = input.required<string | readonly unknown[]>();
    readonly linkClass = input.required<string>();
    readonly blockedBy = input<string | null>(null);
    readonly testId = input<string | null>(null);
}
