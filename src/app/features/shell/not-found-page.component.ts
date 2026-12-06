import { ChangeDetectionStrategy, Component } from "@angular/core";
import { RouterLink } from "@angular/router";
import { buttonClasses, ErrorStateComponent } from "@app/shared";
import { SHELL_TEXTS } from "./shell-texts";

@Component({
    selector: "zx-not-found-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ErrorStateComponent, RouterLink],
    host: { class: "block" },
    template: `
        <zx-error-state
            icon="search_off"
            [title]="texts.notFoundTitle"
            [message]="texts.notFoundMessage"
            [retryable]="false"
        >
            <a routerLink="/" [class]="linkClasses">{{ texts.goHome }}</a>
        </zx-error-state>
    `,
})
export class NotFoundPageComponent {
    protected readonly texts = SHELL_TEXTS;
    protected readonly linkClasses = buttonClasses("primary");
}
