import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Grid,
  Group,
  Pagination,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
} from '@mantine/core';
import { IconFilterOff, IconMoodEmpty } from '@tabler/icons-react';
import { PageSkeleton } from '../components/layout/PageSkeleton';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { PsychologistResultCard } from '../components/search/PsychologistResultCard';
import { usePsychologistSearch } from '../hooks/usePsychologists';
import { USE_MOCKS } from '../config/runtime';
import {
  locationOptions,
  maxPriceCap,
  specialtyOptions,
  weekdayOptions,
} from '../mocks/data';
import type { Modality, PsychologistFilters } from '../types';
import { palette } from '../theme';

const MODALITIES: Modality[] = ['online', 'presencial', 'hibrido'];

const initialFilters: PsychologistFilters = {
  specialty: '',
  modality: 'all',
  location: '',
  weekday: '',
  maxPrice: maxPriceCap,
};

/**
 * Localização e faixa de valor dependem do perfil profissional completo
 * (cidade, UF e valor da sessão), que chega na etapa 3. Em modo API esses dois
 * filtros ficam ocultos: o backend recusa parâmetros fora da lista (RF-010).
 */
const SHOW_PROFILE_FILTERS = USE_MOCKS;

export function PatientSearch() {
  const [params] = useSearchParams();
  // Atalhos do painel abrem a busca já filtrada (ex.: ?modalidade=online).
  const [filters, setFilters] = useState<PsychologistFilters>(() => {
    const m = params.get('modalidade');
    return MODALITIES.includes(m as Modality) ? { ...initialFilters, modality: m as Modality } : initialFilters;
  });
  const [page, setPage] = useState(1);
  const { data: result, isPending, isError, refetch } = usePsychologistSearch(filters, page);
  const data = result?.items ?? [];
  const total = result?.total ?? 0;
  const totalPages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;

  const isFiltered = useMemo(
    () =>
      filters.specialty !== '' ||
      filters.modality !== 'all' ||
      filters.location !== '' ||
      filters.weekday !== '' ||
      filters.maxPrice !== maxPriceCap,
    [filters]
  );

  function set<K extends keyof PsychologistFilters>(
    key: K,
    value: PsychologistFilters[K]
  ) {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  }

  function clearFilters() {
    setFilters(initialFilters);
    setPage(1);
  }

  return (
    <PageSkeleton
      title="Encontrar psicólogos"
      subtitle={
        SHOW_PROFILE_FILTERS
          ? 'Busque profissionais por especialidade, modalidade, disponibilidade, localização e faixa de valor.'
          : 'Busque profissionais por especialidade, modalidade e dia com horário livre.'
      }
    >
      <Stack gap="xl">
        {/* Filtros permitidos — nenhum critério sensível/discriminatório. */}
        <Box className="psi-card" p="lg">
          <Grid gutter="md" align="flex-end">
            <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
              <Select
                label="Especialidade"
                placeholder="Todas"
                data={specialtyOptions}
                value={filters.specialty || null}
                onChange={(v) => set('specialty', v ?? '')}
                clearable
                radius="md"
              />
            </Grid.Col>
            <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
              <Select
                label="Modalidade"
                data={[
                  { value: 'all', label: 'Todas' },
                  { value: 'online', label: 'On-line' },
                  { value: 'presencial', label: 'Presencial' },
                  { value: 'hibrido', label: 'Híbrido' },
                ]}
                value={filters.modality}
                onChange={(v) =>
                  set('modality', (v as PsychologistFilters['modality']) ?? 'all')
                }
                radius="md"
                allowDeselect={false}
              />
            </Grid.Col>
            <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
              <Select
                label="Disponibilidade"
                placeholder="Qualquer dia"
                data={weekdayOptions}
                value={filters.weekday || null}
                onChange={(v) => set('weekday', v ?? '')}
                clearable
                radius="md"
              />
            </Grid.Col>
            {SHOW_PROFILE_FILTERS && (
              <Grid.Col span={{ base: 12, sm: 6, md: 3 }}>
                <Select
                  label="Localização"
                  placeholder="Todas"
                  data={locationOptions}
                  value={filters.location || null}
                  onChange={(v) => set('location', v ?? '')}
                  clearable
                  radius="md"
                />
              </Grid.Col>
            )}
            {SHOW_PROFILE_FILTERS && (
              <Grid.Col span={{ base: 12, md: 9 }}>
                <Text fz={13} fw={500} mb={6}>
                  Faixa de valor — até R$ {filters.maxPrice}
                </Text>
                <Select
                  aria-label="Faixa de valor"
                  data={['90', '130', '160', '190', String(maxPriceCap)].map(
                    (v) => ({ value: v, label: `Até R$ ${v}` })
                  )}
                  value={String(filters.maxPrice)}
                  onChange={(v) => set('maxPrice', Number(v ?? maxPriceCap))}
                  radius="md"
                  allowDeselect={false}
                />
              </Grid.Col>
            )}
            <Grid.Col span={{ base: 12, md: 3 }}>
              <Button
                variant="default"
                radius="md"
                fullWidth
                leftSection={<IconFilterOff size={16} />}
                disabled={!isFiltered}
                onClick={clearFilters}
              >
                Limpar filtros
              </Button>
            </Grid.Col>
          </Grid>
          {!SHOW_PROFILE_FILTERS && (
            <Alert color="gray" variant="light" radius="md" mt="md">
              Filtros por localização e faixa de valor chegam com o perfil profissional completo.
            </Alert>
          )}
        </Box>

        {/* Resultados */}
        {isError ? (
          <ErrorState
            message="Ocorreu um erro ao buscar psicólogos."
            onRetry={() => refetch()}
          />
        ) : isPending ? (
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="lg">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} height={300} radius={22} />
            ))}
          </SimpleGrid>
        ) : data.length === 0 ? (
          <EmptyState
            icon={IconMoodEmpty}
            title="Nenhum psicólogo encontrado"
            description="Tente ampliar os filtros ou limpar a busca."
            action={{ label: 'Limpar filtros', onClick: clearFilters }}
          />
        ) : (
          <Stack gap="md">
            <Text fz={14} c={palette.textSecondary}>
              {total} {total === 1 ? 'profissional encontrado' : 'profissionais encontrados'}
            </Text>
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="lg">
              {data.map((p) => (
                <PsychologistResultCard key={p.id} p={p} />
              ))}
            </SimpleGrid>
            {totalPages > 1 && (
              <Group justify="center" mt="md">
                <Pagination value={page} onChange={setPage} total={totalPages} color="psiGreen" radius="xl" />
              </Group>
            )}
          </Stack>
        )}
      </Stack>
    </PageSkeleton>
  );
}
