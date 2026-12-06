import { Component } from "@angular/core";

@Component({
    selector: "zx-welcome",
    template: `
        <main
            class="bg-background text-on-background font-body text-body-md flex min-h-screen items-center justify-center"
        >
            <div class="p-gutter-md flex flex-col items-center gap-gutter-sm text-center">
                <span
                    class="material-symbols-outlined text-primary text-headline-lg"
                    data-testid="welcome-icon"
                    aria-hidden="true"
                    >account_balance_wallet</span
                >
                <h1 class="font-headline text-headline-md">Zephyrus</h1>
                <p class="text-body-md text-on-surface-variant">Finanzas personales y del hogar.</p>
            </div>
        </main>
    `,
})
export class WelcomeComponent {}
