import { ChangeDetectionStrategy, Component } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LegalLinksComponent } from "@app/shared/legal-links/legal-links.component";
import { ACCOUNT_TEXTS } from "@app/shared/account/account-texts";

// Marco de las pantallas que se abren desde un correo: con o sin sesión, fuera del shell.
@Component({
    selector: "zx-link-page",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [LegalLinksComponent, RouterLink],
    host: { class: "zx-below-banner-pad block" },
    template: `
        <div class="zx-below-banner-min-h flex min-h-screen flex-col bg-background text-on-background">
            <header class="flex justify-center px-gutter-md pt-[max(1.5rem,env(safe-area-inset-top))]">
                <a
                    class="flex min-h-11 items-center gap-gutter-sm rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    routerLink="/"
                >
                    <span
                        class="flex size-10 items-center justify-center rounded bg-primary font-headline text-title-lg text-on-primary"
                        aria-hidden="true"
                        >Z</span
                    >
                    <span class="font-headline text-headline-md tracking-tight text-on-surface">{{ texts.brand }}</span>
                </a>
            </header>
            <main class="flex flex-1 items-center justify-center px-gutter-md py-gutter-lg">
                <section
                    class="zx-content-in flex w-full max-w-[28rem] flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-5 shadow-sm sm:p-8"
                >
                    <ng-content />
                </section>
            </main>
            <footer class="pb-[max(1rem,env(safe-area-inset-bottom))]">
                <zx-legal-links />
            </footer>
        </div>
    `,
})
export class LinkPageComponent {
    protected readonly texts = ACCOUNT_TEXTS;
}
