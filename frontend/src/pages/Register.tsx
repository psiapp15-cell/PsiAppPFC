import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  Autocomplete,
  Button,
  Group,
  NumberInput,
  PasswordInput,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { IconId, IconLock, IconMail, IconPhone, IconUser } from '@tabler/icons-react';
import { AuthShell } from './AuthShell';
import { useAuthStore } from '../stores/authStore';
import { ApiError, errorMessage } from '../services/http';
import { specialtyOptions } from '../mocks/data';
import { TermsCheckbox } from '../components/common/TermsCheckbox';
import { homeFor } from '../utils/home';
import { UF_OPTIONS } from '../utils/uf';
import { DemoModeAlert } from '../components/common/DemoModeNotice';
import type { RegisterRequest, UserRole } from '../types';

/** Mesmas regras do backend (auth/schemas.ts), para o erro aparecer antes do envio. */
const CRP_REGEX = /^(CRP\s*)?\d{2}\/\d{4,6}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_AGE = 18;

export interface RegisterFormValues {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  birthDate: string;
  phone: string;
  crp: string;
  specialty: string;
  approach: string;
  bio: string;
  price: number | string;
  city: string;
  state: string;
  acceptTerms: boolean;
}

const initialValues: RegisterFormValues = {
  name: '',
  email: '',
  password: '',
  confirmPassword: '',
  birthDate: '',
  phone: '',
  crp: '',
  specialty: '',
  approach: '',
  bio: '',
  price: '',
  city: '',
  state: '',
  acceptTerms: false,
};

function isAdult(ymd: string, now = new Date()): boolean {
  const birth = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return false;
  const limit = new Date(now);
  limit.setFullYear(limit.getFullYear() - MIN_AGE);
  return birth <= limit;
}

/** Validação por campo (RF-001 e RF-003). Exportada para os testes. */
export function validateRegister(values: RegisterFormValues, role: UserRole): Partial<Record<keyof RegisterFormValues, string>> {
  const errors: Partial<Record<keyof RegisterFormValues, string>> = {};
  if (values.name.trim().length < 2) errors.name = 'Informe seu nome completo.';
  if (!EMAIL_REGEX.test(values.email.trim())) errors.email = 'E-mail inválido.';
  if (values.password.length < 8) errors.password = 'A senha deve ter ao menos 8 caracteres.';
  else if (!/[A-Za-z]/.test(values.password) || !/\d/.test(values.password)) {
    errors.password = 'A senha deve conter letras e números.';
  }
  if (values.confirmPassword !== values.password) errors.confirmPassword = 'As senhas não conferem.';
  if (!values.acceptTerms) errors.acceptTerms = 'É preciso aceitar para criar a conta.';

  if (role === 'patient') {
    if (!values.birthDate) errors.birthDate = 'Informe sua data de nascimento.';
    else if (!isAdult(values.birthDate)) errors.birthDate = 'É necessário ter ao menos 18 anos.';
    if (values.phone && !/^[\d\s()+-]{8,20}$/.test(values.phone)) errors.phone = 'Telefone inválido.';
  } else {
    if (!CRP_REGEX.test(values.crp.trim())) errors.crp = 'CRP inválido (use região/número, ex.: 06/123456).';
    if (values.bio.length > 1000) errors.bio = 'Até 1.000 caracteres.';
  }
  return errors;
}

/** Formulário → corpo de POST /auth/register (só os campos do perfil escolhido). */
export function toRegisterRequest(values: RegisterFormValues, role: UserRole): RegisterRequest {
  const base = {
    name: values.name,
    email: values.email,
    password: values.password,
    acceptTerms: values.acceptTerms,
  };
  return role === 'patient'
    ? { ...base, role: 'PATIENT', birthDate: values.birthDate, phone: values.phone }
    : {
        ...base,
        role: 'PSYCHOLOGIST',
        crp: values.crp,
        specialty: values.specialty,
        approach: values.approach,
        bio: values.bio,
        sessionPriceCents: values.price === '' ? undefined : Math.round(Number(values.price) * 100),
        city: values.city,
        state: values.state,
      };
}

export function Register() {
  const navigate = useNavigate();
  const signUp = useAuthStore((s) => s.signUp);
  // Convite no fragmento (#convite=...): não vai ao servidor nem ao histórico de acessos.
  const inviteToken = new URLSearchParams(useLocation().hash.slice(1)).get('convite') ?? undefined;
  const clinicId = useSearchParams()[0].get('clinica') ?? undefined;
  const [role, setRole] = useState<UserRole>(inviteToken ? 'psychologist' : 'patient');
  const [loading, setLoading] = useState(false);

  const form = useForm<RegisterFormValues>({
    mode: 'controlled',
    initialValues,
    validate: (values) => validateRegister(values, role),
  });

  async function handleSubmit(values: RegisterFormValues) {
    setLoading(true);
    try {
      const realRole = await signUp({
        ...toRegisterRequest(values, role),
        ...(inviteToken ? { inviteToken } : clinicId ? { tenantId: clinicId } : {}),
      });
      notifications.show({
        color: 'psiGreen',
        title: 'Conta criada',
        message: 'Bem-vindo(a) ao PsiApp!',
      });
      navigate(homeFor(realRole));
    } catch (err) {
      if (err instanceof ApiError) {
        // 400 com erros por campo (Zod) e 409 de e-mail repetido voltam para o campo certo.
        const fieldErrors = err.fieldErrors;
        if (Object.keys(fieldErrors).length > 0) form.setErrors(fieldErrors);
        if (err.code === 'EMAIL_JA_CADASTRADO') form.setFieldError('email', err.message);
      }
      notifications.show({
        color: 'red',
        title: 'Não foi possível criar a conta',
        message: errorMessage(err),
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell title="Criar conta" subtitle="Comece sua jornada de cuidado no PsiApp.">
      <form onSubmit={form.onSubmit(handleSubmit)} noValidate>
        <Stack gap="md">
          <DemoModeAlert />
          {inviteToken && (
            <Text fz={14}>Você foi convidado(a) por uma clínica. Use o e-mail que recebeu o convite.</Text>
          )}
          {!inviteToken && <SegmentedControl
            fullWidth
            radius="xl"
            color="psiGreen"
            value={role}
            onChange={(v) => {
              setRole(v as UserRole);
              form.clearErrors();
            }}
            data={[
              { label: 'Sou Paciente', value: 'patient' },
              { label: 'Sou Psicólogo', value: 'psychologist' },
            ]}
          />}
          <TextInput
            label="Nome completo"
            placeholder="Seu nome"
            radius="md"
            withAsterisk
            leftSection={<IconUser size={16} />}
            {...form.getInputProps('name')}
          />
          <TextInput
            label="E-mail"
            placeholder="seu@email.com"
            type="email"
            radius="md"
            withAsterisk
            leftSection={<IconMail size={16} />}
            {...form.getInputProps('email')}
          />

          {role === 'patient' ? (
            <Group grow align="flex-start">
              <TextInput
                label="Data de nascimento"
                type="date"
                radius="md"
                withAsterisk
                {...form.getInputProps('birthDate')}
              />
              <TextInput
                label="Telefone"
                placeholder="(62) 99999-0000"
                radius="md"
                leftSection={<IconPhone size={16} />}
                {...form.getInputProps('phone')}
              />
            </Group>
          ) : (
            <>
              <Group grow align="flex-start">
                <TextInput
                  label="CRP"
                  placeholder="06/123456"
                  radius="md"
                  withAsterisk
                  leftSection={<IconId size={16} />}
                  {...form.getInputProps('crp')}
                />
                <Autocomplete
                  label="Especialidade"
                  placeholder="Ex.: Ansiedade"
                  data={specialtyOptions}
                  radius="md"
                  {...form.getInputProps('specialty')}
                />
              </Group>
              <TextInput
                label="Abordagem terapêutica"
                placeholder="Ex.: Terapia Cognitivo-Comportamental"
                radius="md"
                {...form.getInputProps('approach')}
              />
              <Group grow align="flex-start">
                <TextInput label="Cidade" radius="md" maxLength={80} {...form.getInputProps('city')} />
                <Select label="Estado" radius="md" data={UF_OPTIONS} searchable {...form.getInputProps('state')} />
                <NumberInput
                  label="Valor da sessão"
                  prefix="R$ "
                  decimalSeparator=","
                  decimalScale={2}
                  min={0}
                  max={10000}
                  radius="md"
                  {...form.getInputProps('price')}
                />
              </Group>
              <Textarea
                label="Sobre você"
                placeholder="Conte como é o seu atendimento (até 1.000 caracteres)"
                autosize
                minRows={2}
                maxLength={1000}
                radius="md"
                {...form.getInputProps('bio')}
              />
            </>
          )}

          <PasswordInput
            label="Senha"
            placeholder="Mínimo 8 caracteres, com letras e números"
            radius="md"
            withAsterisk
            leftSection={<IconLock size={16} />}
            {...form.getInputProps('password')}
          />
          <PasswordInput
            label="Confirmar senha"
            placeholder="Repita a senha"
            radius="md"
            withAsterisk
            leftSection={<IconLock size={16} />}
            {...form.getInputProps('confirmPassword')}
          />
          <TermsCheckbox {...form.getInputProps('acceptTerms', { type: 'checkbox' })} />
          <Button type="submit" color="psiGreen" radius="xl" size="md" fullWidth loading={loading}>
            Criar conta
          </Button>
          <Group justify="center" gap={6}>
            <Text fz={13} c="var(--psi-text-2)">
              Já tem conta?
            </Text>
            <Text component={Link} to="/login" fz={13} fw={600} c="var(--psi-green)">
              Entrar
            </Text>
          </Group>
          {!inviteToken && (
            <Text component={Link} to="/register-clinic" fz={13} fw={600} c="var(--psi-green)" ta="center">
              Cadastrar uma clínica
            </Text>
          )}
        </Stack>
      </form>
    </AuthShell>
  );
}
