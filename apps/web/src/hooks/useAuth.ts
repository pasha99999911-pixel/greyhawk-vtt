import { useQuery } from '@tanstack/react-query';
import type { PublicAccount } from '@greyhawk/shared';
import { apiFetch, type AuthMeResponse } from '../lib/api';
import { useUiStore } from '../stores/uiStore';

export function useAuthQuery() {
  return useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => apiFetch<AuthMeResponse>('/api/auth/me'),
    staleTime: 60_000
  });
}

export function useAccountsQuery(enabled: boolean) {
  return useQuery({
    queryKey: ['accounts'],
    queryFn: () => apiFetch<{ accounts: PublicAccount[] }>('/api/accounts'),
    enabled,
    staleTime: 30_000
  });
}

export function useEffectiveViewer() {
  const authQuery = useAuthQuery();
  const impersonateAccountId = useUiStore((s) => s.impersonateAccountId);
  const setImpersonateAccountId = useUiStore((s) => s.setImpersonateAccountId);

  const actualIsDm = Boolean(authQuery.data?.isDm);
  const accountsQuery = useAccountsQuery(actualIsDm);
  const accounts = accountsQuery.data?.accounts ?? [];

  const impersonatedAccount =
    actualIsDm && impersonateAccountId
      ? accounts.find((acc) => acc.id === impersonateAccountId) ?? null
      : null;

  const isImpersonating = Boolean(actualIsDm && impersonatedAccount);
  const isDm = isImpersonating ? false : actualIsDm;
  const viewer = isImpersonating ? impersonatedAccount : (authQuery.data?.account ?? null);
  const role: 'dm' | 'player' | 'guest' = isImpersonating
    ? 'player'
    : (authQuery.data?.role ?? 'guest');

  return {
    isLoading: authQuery.isLoading,
    actualIsDm,
    actualRole: authQuery.data?.role ?? 'guest',
    actualAccount: authQuery.data?.account ?? null,
    isDm,
    role,
    viewer,
    isImpersonating,
    impersonatedAccount,
    stopImpersonating: () => setImpersonateAccountId(null)
  };
}
