import { afterNextRender, ChangeDetectionStrategy, Component, type ElementRef, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import { buttonClasses } from "@app/shared/button/button.component";
import { LinkPageComponent } from "@app/shared/link-page/link-page.component";
import { DELETE_ACCOUNT_TEXTS } from "./delete-account-texts";

@Component({
    selector: "zx-account-deleted-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [LinkPageComponent, RouterLink],
    host: { class: "block" },
    template: `
        <zx-link-page>
            <h1 #title tabindex="-1" class="font-headline text-headline-md text-balance text-on-surface">
                {{ texts.farewellTitle }}
            </h1>
            <p class="text-body-md text-on-surface-variant text-pretty">{{ texts.farewellBody }}</p>
            <a [class]="primary" routerLink="/acceso">{{ texts.farewellHome }}</a>
        </zx-link-page>
    `,
})
export class AccountDeletedPageComponent {
    private readonly title = viewChild.required<ElementRef<HTMLElement>>("title");

    protected readonly texts = DELETE_ACCOUNT_TEXTS;
    protected readonly primary = buttonClasses("primary");

    constructor() {
        afterNextRender(() => {
            this.title().nativeElement.focus();
        });
    }
}
