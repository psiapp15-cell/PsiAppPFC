import { DEFAULT_THEME, createTheme, type MantineColorsTuple } from '@mantine/core';

const psiGreen: MantineColorsTuple = [
  '#eef3ee',
  '#dce6dd',
  '#b6ccb9',
  '#8fb293',
  '#719c76',
  '#5f8f66',
  '#54885c',
  '#3d6b45',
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

/** Troca só o tom 7 (o usado em textos e botões) por um com contraste AA. */
function withAccessibleShade(name: keyof typeof DEFAULT_THEME.colors, shade: string): MantineColorsTuple {
  const colors = [...DEFAULT_THEME.colors[name]];
  colors[7] = shade;
  return colors as unknown as MantineColorsTuple;
}

export const theme = createTheme({
  primaryColor: 'psiGreen',
  // Tom 7: texto branco sobre o verde passa de 4,5:1 (WCAG AA); o 5 dava 3,7:1.
  primaryShade: 7,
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
    red: withAccessibleShade('red', '#c92a2a'),
    orange: withAccessibleShade('orange', '#a33c06'),
    yellow: withAccessibleShade('yellow', '#8a5a00'),
    grape: withAccessibleShade('grape', '#862e9c'),
  },
  components: {
    // A foto sempre aparece ao lado do nome: para o leitor de tela é decorativa.
    Avatar: { defaultProps: { alt: '' } },
    Notification: {
      defaultProps: { closeButtonProps: { 'aria-label': 'Fechar aviso' } },
      styles: { description: { color: 'var(--psi-text-2)' } },
    },
    Pagination: {
      defaultProps: {
        getControlProps: (control: 'first' | 'previous' | 'next' | 'last') => ({
          'aria-label': { first: 'Primeira página', previous: 'Página anterior', next: 'Próxima página', last: 'Última página' }[control],
        }),
      },
    },
    // Tabela larga no celular rola também pelo teclado.
    TableScrollContainer: { defaultProps: { type: 'native', tabIndex: 0, role: 'region', 'aria-label': 'Tabela' } },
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
