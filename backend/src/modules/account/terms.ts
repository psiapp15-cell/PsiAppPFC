/**
 * Documentos que o usuário precisa aceitar (RF-021, RNE-022). Ao publicar um
 * texto novo, troque a versão: quem aceitou a anterior verá o aceite de novo.
 */
export const CURRENT_TERMS = { TERMOS_DE_USO: '1.0', POLITICA_DE_PRIVACIDADE: '1.0' } as const;

export function consentRows(tenantId: string, ip?: string) {
  return Object.entries(CURRENT_TERMS).map(([document, version]) => ({ tenantId, document, version, ip }));
}

/** Documentos vigentes que ainda não foram aceitos. */
export function pendingDocuments(accepted: { document: string; version: string }[]): string[] {
  return Object.entries(CURRENT_TERMS)
    .filter(([document, version]) => !accepted.some((c) => c.document === document && c.version === version))
    .map(([document]) => document);
}
