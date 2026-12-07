/** @type {import('tailwindcss').Config} */

/** Colore semantico letto da una variabile CSS di `client/src/style.css`. */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  // Il tema scuro si attiva aggiungendo la classe `dark` alla radice: la
  // scelta dell'utente vive nelle preferenze, non nel sistema operativo.
  darkMode: 'class',
  content: ['./client/index.html', './client/src/**/*.{vue,js}'],
  theme: {
    extend: {
      screens: {
        // Finestre basse (800×600): i dialoghi lunghi compattano le parti fisse.
        short: { raw: '(max-height: 720px)' },
      },
      colors: {
        canvas: token('canvas'),
        surface: {
          DEFAULT: token('surface'),
          sunken: token('surface-sunken'),
          hover: token('surface-hover'),
        },
        field: token('field'),
        desk: token('desk'),
        line: { DEFAULT: token('line'), strong: token('line-strong') },
        ink: { DEFAULT: token('ink'), muted: token('ink-muted'), subtle: token('ink-subtle') },
        accent: {
          DEFAULT: token('accent'),
          hover: token('accent-hover'),
          ink: token('accent-ink'),
          soft: token('accent-soft'),
          line: token('accent-line'),
        },
        'on-accent': token('on-accent'),
        focus: token('focus'),
        info: { bg: token('info-bg'), line: token('info-line'), ink: token('info-ink') },
        success: { bg: token('success-bg'), line: token('success-line'), ink: token('success-ink') },
        danger: { bg: token('danger-bg'), line: token('danger-line'), ink: token('danger-ink') },
        warn: { ink: token('warn-ink') },
        pdfa: { bg: token('pdfa-bg'), line: token('pdfa-line'), ink: token('pdfa-ink') },
        heart: token('heart'),
        scrim: 'rgb(var(--scrim))',
      },
      borderRadius: {
        control: 'var(--radius-control)',
        panel: 'var(--radius-panel)',
      },
      boxShadow: {
        raised: '0 1px 2px 0 rgb(var(--shadow-rgb) / var(--shadow-alpha))',
        'raised-hover':
          '0 2px 6px -1px rgb(var(--shadow-rgb) / calc(var(--shadow-alpha) * 1.5)), 0 1px 2px 0 rgb(var(--shadow-rgb) / var(--shadow-alpha))',
        overlay:
          '0 20px 40px -12px rgb(var(--shadow-rgb) / calc(var(--shadow-alpha) * 3)), 0 4px 12px -4px rgb(var(--shadow-rgb) / var(--shadow-alpha))',
      },
      transitionDuration: {
        DEFAULT: 'var(--duration-fast)',
        fast: 'var(--duration-fast)',
        base: 'var(--duration-base)',
      },
      transitionTimingFunction: {
        DEFAULT: 'var(--ease-standard)',
        standard: 'var(--ease-standard)',
      },
      maxHeight: {
        // Il velo dei dialoghi ha 0,5 rem di margine (1 rem da `sm`) per lato.
        dialog: 'calc(100dvh - 1rem)',
        'dialog-sm': 'calc(100dvh - 2rem)',
      },
      aspectRatio: {
        // Scheletro del foglio mentre il visualizzatore apre il documento (A4).
        sheet: '1 / 1.414',
      },
      height: {
        // Foglio d'anteprima della firma: lascia spazio ai campi del dialogo.
        sheet: '46vh',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'dialog-in': {
          from: { opacity: '0', transform: 'translateY(4px) scale(0.98)' },
          to: { opacity: '1', transform: 'none' },
        },
        // Il cuore dell'invito a donare batte una volta all'apertura.
        'heart-beat': {
          '0%': { opacity: '0', transform: 'scale(0.6)' },
          '55%': { opacity: '1', transform: 'scale(1.14)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        // Pannello laterale sovrapposto del visualizzatore (sotto i 960 px).
        'sidebar-in': {
          from: { opacity: '0', transform: 'translateX(-8px)' },
          to: { opacity: '1', transform: 'none' },
        },
      },
      animation: {
        'fade-in': 'fade-in var(--duration-base) var(--ease-standard)',
        'dialog-in': 'dialog-in var(--duration-base) var(--ease-standard)',
        'sidebar-in': 'sidebar-in var(--duration-base) var(--ease-standard)',
        'heart-beat': 'heart-beat 560ms cubic-bezier(0.16, 1, 0.3, 1) 140ms both',
      },
    },
  },
  plugins: [],
}
