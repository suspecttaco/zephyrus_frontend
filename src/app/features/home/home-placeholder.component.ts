import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { AuthService, ROLE_LABELS } from "@app/core/auth";
import { ButtonComponent } from "@app/shared";

@Component({
    selector: "zx-home-placeholder",
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonComponent],
    template: `
        <main
            class="bg-background text-on-background font-body text-body-md flex min-h-screen items-center justify-center p-gutter-md"
        >
            <section
                class="bg-surface border-outline-variant p-gutter-lg flex w-full max-w-md flex-col gap-gutter-md rounded border"
            >
                <h1 class="font-headline text-headline-md text-on-surface">Hola, {{ auth.user()?.name }}</h1>
                <dl class="flex flex-col gap-gutter-xs">
                    <div class="flex flex-col">
                        <dt class="font-label text-label-md text-on-surface-variant">Correo electrónico</dt>
                        <dd class="text-body-md text-on-surface">{{ auth.user()?.email }}</dd>
                    </div>
                    <div class="flex flex-col">
                        <dt class="font-label text-label-md text-on-surface-variant">Rol</dt>
                        <dd class="text-body-md text-on-surface">{{ roleLabel() }}</dd>
                    </div>
                </dl>
                <button zxButton type="button" variant="secondary" (click)="logout()">Cerrar sesión</button>
            </section>
        </main>
    `,
})
export class HomePlaceholderComponent {
    protected readonly auth = inject(AuthService);
    protected readonly roleLabel = computed(() => {
        const role = this.auth.role();
        return role ? ROLE_LABELS[role] : "";
    });

    protected logout(): void {
        void this.auth.logout();
    }
}
