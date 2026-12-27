// A theme colour that takes opacity modifiers (border-theme-border/60). The colours are CSS variables, which
// Tailwind can't split into channels, so a modifier mixes with transparent; plain classes stay the bare variable.
const themeColor = (variable) => ({ opacityValue }) =>
  opacityValue === undefined || String(opacityValue).startsWith('var(')
    ? `var(${variable})`
    : `color-mix(in srgb, var(${variable}) calc(${opacityValue} * 100%), transparent)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        serif: ['var(--font-headline, "Newsreader")', 'Georgia', 'Cambria', '"Times New Roman"', 'serif'],
        sans: ['var(--font-body, "Inter")', 'Arial', 'Helvetica', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'Menlo', 'Monaco', 'Consolas', '"Liberation Mono"', 'monospace'],
      },
      colors: {
        'on-accent': themeColor('--color-on-accent'),
        theme: {
          bg: themeColor('--color-bg'),
          surface: themeColor('--color-surface'),
          card: themeColor('--color-card'),
          border: themeColor('--color-border'),
          'border-strong': themeColor('--color-border-strong'),
          text: themeColor('--color-text'),
          'text-muted': themeColor('--color-text-muted'),
          accent: themeColor('--color-accent'),
          'accent-hover': themeColor('--color-accent-hover'),
          'accent-subtle': themeColor('--color-accent-subtle'),
        }
      }
    },
  },
  plugins: [],
}
