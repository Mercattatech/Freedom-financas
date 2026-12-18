import React, { createContext, useContext, useMemo, useState, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { biz, companyStore } from './api';

const MATRIX = {
  OWNER: ['*'],
  ADMIN: ['*'],
  GERENTE_FILIAL: [
    'financeiro:write', 'cadastros:write', 'contratos:write', 'relatorios:read',
    'operacional:write', 'comercial:write', 'clientes:write',
    'rent:read', 'rent:fleet:write', 'rent:ops:write', 'rent:contracts:write',
    'rent:workshop:write', 'rent:fines:write', 'rent:finance:write', 'rent:config:write',
  ],
  GESTOR_FROTA: ['cadastros:write', 'operacional:write', 'relatorios:read', 'rent:read', 'rent:fleet:write', 'rent:ops:write', 'rent:workshop:write', 'rent:fines:write'],
  ATENDENTE: ['clientes:write', 'comercial:write', 'operacional:write', 'rent:read', 'rent:ops:write', 'rent:contracts:write'],
  FINANCEIRO: ['financeiro:write', 'cadastros:write', 'contratos:write', 'relatorios:read', 'operacional:write', 'comercial:write', 'clientes:write', 'rent:read', 'rent:contracts:write', 'rent:finance:write'],
  COMERCIAL: ['comercial:write', 'clientes:write', 'rent:read', 'rent:ops:write', 'rent:contracts:write'],
  OFICINA: ['operacional:write', 'rent:read', 'rent:workshop:write'],
  MULTAS: ['rent:read', 'rent:fines:write'],
  VISTORIADOR: ['operacional:write', 'rent:read', 'rent:ops:write'],
  OPERACIONAL: ['operacional:write', 'rent:read', 'rent:fleet:write', 'rent:ops:write'],
  CLIENTE_CORPORATIVO: ['rent:portal:read'],
  AUDITOR: ['relatorios:read', 'rent:read', 'config:read'],
  LEITURA: ['relatorios:read', 'rent:read'],
  COLABORADOR: ['financeiro:write'],
};

const Ctx = createContext(null);

export function BizProvider({ children }) {
  const [companyId, setCompanyIdState] = useState(companyStore.get());
  const qc = useQueryClient();

  const companiesQ = useQuery({ queryKey: ['biz', 'companies'], queryFn: () => biz('/companies'), staleTime: 60_000 });
  const companies = companiesQ.data || [];
  const current = companies.find((c) => c.id === companyId) || companies[0] || null;
  if (current && current.id !== companyId) companyStore.set(current.id);

  const meQ = useQuery({
    queryKey: ['biz', current?.id, 'me'],
    queryFn: () => biz('/me'),
    enabled: !!current?.id,
    staleTime: 60_000,
  });

  const setCompanyId = useCallback((id) => {
    companyStore.set(id);
    setCompanyIdState(id);
    qc.removeQueries({ predicate: (q) => q.queryKey[0] === 'biz' && q.queryKey[1] !== 'companies' });
  }, [qc]);

  const value = useMemo(() => {
    const papel = current?.papel;
    const modulosAtivos = current?.modulos_ativos || [];
    const can = (perm) => {
      const l = MATRIX[papel] || [];
      if (l.includes('*') || l.includes(perm)) return true;
      if (perm === 'rent:read' && l.some((p) => p.startsWith('rent:') && p !== 'rent:portal:read')) return true;
      return false;
    };
    const hasModule = (code) => modulosAtivos.includes(code);
    return {
      companies,
      company: current,
      companyId: current?.id,
      papel,
      isPlatformAdmin: !!meQ.data?.is_platform_admin,
      modulosAtivos,
      hasModule,
      can,
      setCompanyId,
      loading: companiesQ.isLoading,
      error: companiesQ.error,
      refetchCompanies: companiesQ.refetch,
    };
  }, [companies, current, meQ.data?.is_platform_admin, companiesQ.isLoading, companiesQ.error, companiesQ.refetch, setCompanyId]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useBiz = () => useContext(Ctx);

// Consulta escopada pela empresa atual
export function useBizQuery(path, query, opts = {}) {
  const { companyId } = useBiz();
  return useQuery({
    queryKey: ['biz', companyId, path, query || null],
    queryFn: () => biz(path, { query }),
    enabled: !!companyId && opts.enabled !== false,
    staleTime: 15_000,
    ...opts,
  });
}

// Mutação que invalida os dados da empresa e mostra feedback
export function useBizMutation(fn, { success, onSuccess } = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data, vars) => {
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'biz' });
      if (success) toast.success(typeof success === 'function' ? success(data, vars) : success);
      onSuccess?.(data, vars);
    },
    onError: (e) => toast.error(e.message || 'Não foi possível concluir'),
  });
}
