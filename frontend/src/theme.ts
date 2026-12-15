import { createTheme, type MantineColorsTuple } from '@mantine/core';

const psiGreen: MantineColorsTuple = [
  '#eef3ee',
  '#dce6dd',
  '#b6ccb9',
  '#8fb293',
  '#719c76',
  '#5f8f66',
  '#54885c',
  '#43744b',
  '#396740',
  '#2c5934',
];

// Tons escuros (modo noturno), alinhados às variáveis --psi-* do tema escuro.
const dark: MantineColorsTuple = [
  '#e9e6e1',
  '#c9c4bc',
  '#a8a29a',
  '#7d786f',
  '#3a423d',
  '#2f3632',
  '#232925',
  '#181c1a',
  '#131614',
  '#0e100f',
];

const psiTeal: MantineColorsTuple = [
  '#e7f2f2',
  '#d3e3e4',
  '#a6c6c8',
  '#76a8ab',
  '#508f93',
  '#388286',
  '#287b7f',
  '#176a6e',
  '#055e62',
  '#005155',
];

export const theme = createTheme({
  primaryColor: 'psiGreen',
  primaryShade: 5,
  fontFamily:
    "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  headings: {
    fontFamily:
      "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontWeight: '700',
  },
  defaultRadius: 'lg',
  radius: {
    xs: '8px',
    sm: '12px',
    md: '16px',
    lg: '20px',
    xl: '26px',
  },
  colors: {
    psiGreen,
    psiTeal,
    dark,
  },
  white: '#ffffff',
  black: '#1f1f1f',
});

// Valores vêm das variáveis CSS de styles/global.css, que trocam no modo noturno.
export const palette = {
  bg: 'var(--psi-bg)',
  green: 'var(--psi-green)',
  greenDark: 'var(--psi-green-dark)',
  teal: 'var(--psi-teal)',
  card: 'var(--psi-card)',
  textPrimary: 'var(--psi-text)',
  textSecondary: 'var(--psi-text-2)',
  border: 'var(--psi-border)',
};
