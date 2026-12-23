import { ChangeDetectionStrategy, Component } from "@angular/core";
import { RouterLink } from "@angular/router";
import { SHELL_TEXTS } from "./shell-texts";

@Component({
    selector: "zx-not-found-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: "flex items-center justify-center py-gutter-xl" },
    styles: ":host { min-height: 60dvh; }",
    template: `
        <section
            class="zx-content-in flex w-full max-w-lg flex-col items-center gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-xl text-center"
            aria-labelledby="not-found-title"
        >
            <div
                class="flex h-12 w-12 items-center justify-center rounded-full bg-error-container text-on-error-container"
                aria-hidden="true"
            >
                <span class="material-symbols-outlined text-[24px]">search_off</span>
            </div>
            <div class="flex flex-col gap-gutter-xs">
                <h1 id="not-found-title" class="font-headline text-headline-md text-on-surface text-balance">
                    {{ texts.notFoundTitle }}
                </h1>
                <p class="font-body text-body-md text-on-surface-variant text-pretty">{{ texts.notFoundMessage }}</p>
            </div>
            <a
                routerLink="/"
                class="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-gutter-lg font-label text-label-lg text-on-primary transition-opacity duration-state-change hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >{{ texts.goHome }}</a
            >
        </section>
    `,
})
export class NotFoundPageComponent {
    protected readonly texts = SHELL_TEXTS;
}
