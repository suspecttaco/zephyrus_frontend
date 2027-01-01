import { InjectionToken } from "@angular/core";

// Carga del código del aviso; la registra la raíz de composición para que `core` no dependa de la pantalla.
// En su propio archivo: la raíz está en el paquete inicial y el servicio arrastraría el motor de diálogos.
export const NEWS_NOTICE_LOADER = new InjectionToken<() => Promise<unknown>>("NEWS_NOTICE_LOADER", {
    factory: () => () => Promise.resolve(),
});
