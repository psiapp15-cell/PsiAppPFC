import { Anchor, Checkbox, type CheckboxProps } from '@mantine/core';

/** Aceite explícito (RF-021): começa desmarcado e leva aos documentos completos. */
export function TermsCheckbox(props: CheckboxProps) {
  return (
    <Checkbox
      radius={4}
      {...props}
      label={
        <>
          Li e aceito os{' '}
          <Anchor href="/terms" target="_blank" fz="inherit">
            Termos de Uso
          </Anchor>{' '}
          e a{' '}
          <Anchor href="/privacy" target="_blank" fz="inherit">
            Política de Privacidade
          </Anchor>
        </>
      }
    />
  );
}
