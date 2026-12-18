import type { Dialog, DialogRef } from "@angular/cdk/dialog";
import { DialogConfig } from "@angular/cdk/dialog";
import type { ComponentType } from "@angular/cdk/portal";
import { BreakpointObserver } from "@angular/cdk/layout";
import { inject, type Signal, type WritableSignal } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import type { Router } from "@angular/router";
import { NavigationEnd } from "@angular/router";
import { DESKTOP_QUERY } from "@app/shared";
import { firstValueFrom, map } from "rxjs";

const EXIT_MS = 200;

export interface AdminDialogOptions {
    labelledBy: string;
    autoFocus: string;
}

// Cierra con la animación de salida y deja que `restoreFocus` devuelva el foco a quien abrió el diálogo.
export async function exitDialog<R, C>(
    ref: DialogRef<R, C>,
    closing: WritableSignal<boolean>,
    result?: R,
): Promise<void> {
    if (closing()) {
        return;
    }
    closing.set(true);
    ref.overlayRef.backdropElement?.classList.add("zx-scrim-out");
    await new Promise((resolve) => setTimeout(resolve, EXIT_MS));
    ref.close(result);
}

export async function openAdminDialog<R, C>(
    dialog: Dialog,
    router: Router,
    component: ComponentType<C>,
    data: unknown,
    options: AdminDialogOptions,
): Promise<R | undefined> {
    const config = Object.assign(new DialogConfig<unknown, DialogRef<R, C>>(), {
        data,
        role: "dialog",
        ariaModal: true,
        ariaLabelledBy: options.labelledBy,
        autoFocus: options.autoFocus,
        restoreFocus: true,
        hasBackdrop: true,
        backdropClass: "zx-scrim",
        disableClose: true,
        closeOnNavigation: true,
        closeOnDestroy: true,
    });
    const ref = dialog.open<R, unknown, C>(component, config);
    const sub = router.events.subscribe((event) => {
        if (event instanceof NavigationEnd) {
            ref.close();
        }
    });
    const result = await firstValueFrom(ref.closed, { defaultValue: undefined });
    sub.unsubscribe();
    return result;
}

export function injectDesktop(): Signal<boolean> {
    return toSignal(
        inject(BreakpointObserver)
            .observe(DESKTOP_QUERY)
            .pipe(map((state) => state.matches)),
        { initialValue: false },
    );
}
