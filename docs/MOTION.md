# Motion Design y Living Interface

Sistema centralizado de animaciones y microinteracciones de NEXUS. Todo el movimiento se define en `src/index.css` y se reutiliza mediante clases de utilidad y tokens. No se añadieron dependencias.

## Tokens

En `:root`:

- Duraciones: `--motion-instant` (80 ms), `--motion-fast` (140 ms), `--motion-base` (220 ms), `--motion-slow` (360 ms), `--motion-slower` (560 ms).
- Curvas: `--ease-out-soft`, `--ease-in-out-soft`, `--ease-spring`, `--ease-emphasis`.
- Ritmo: `--motion-stagger` (40 ms) para apariciones escalonadas.

## Clases de utilidad

- Entrada: `.motion-fade`, `.motion-rise`, `.motion-scale`, `.motion-slide-up`, `.motion-slide-in-right`, `.motion-pop`, `.motion-celebrate`.
- Escalonado: `.motion-stagger` (aplica aparición escalonada a los hijos directos).
- Microinteracciones: `.motion-hover-lift`, `.motion-press`.
- Continuas: `.motion-pulse`, `.motion-breathe`, `.motion-float`, `.motion-spin-slow`, `.motion-glow`.

## Animus

- La barra de progreso usa `.animus-fill` con transición de anchura con `--ease-emphasis`.
- El porcentaje tiene `.animus-percent` (aparición con desplazamiento) y se reanima al cambiar.
- Las categorías usan `.animus-category-row` y el listado `.motion-stagger`.
- El botón de recalcular pulsa con `.animus-sync-pulse` mientras carga.
- Los hitos alcanzados usan `.animus-milestone-reached`.

## Ordis Companion

`CompanionAvatar` acepta `state`: `idle`, `listening`, `thinking`, `speaking`, `celebrating`. Cada estado ajusta el halo y el anillo:

- `idle`: respiración lenta y giro lento.
- `listening`: pulso más rápido.
- `thinking`: pulso y giro rápidos (mientras procesa una consulta).
- `speaking`: brillo suave.
- `celebrating`: animación de celebración.

El botón flotante y el panel usan transiciones CSS existentes (`slide-up`, hover). Funciona con y sin proveedor de IA porque el estado se deriva de la actividad local.

## Interfaz general

- Botones: escala activa (`active:scale-[0.98]`).
- Tarjetas: elevación y desplazamiento sutil al pasar el cursor.
- Sidebar: transiciones de fondo y color ya existentes, más indicador activo.
- Diálogos: fade del fondo y escala del contenido (Radix).
- Notificaciones: gestionadas por `sonner`.
- Cambio de tema: transición de color de fondo en `html`.
- Carga: `Skeleton` con brillo `sheen`.

## Respeto a `prefers-reduced-motion`

La media query final anula duraciones e iteraciones de animación a 1 ms. Las animaciones continuas dejan de repetirse. El sistema no usa timers permanentes ni bucles de animación en JavaScript.

## Limitaciones

- El Universo (Cytoscape) gestiona sus propias animaciones internas; solo se aplican microinteracciones a los controles (botones de zoom) para no afectar el rendimiento con miles de nodos.
- La animación del número del porcentaje de Animus es CSS, no un conteo interpolado en JavaScript.
- Algunos componentes de terceros (Radix, sonner) usan sus propias animaciones, coherentes con los tokens pero no idénticas.
- No se modificó la lógica de negocio, la base de datos ni los datos existentes.