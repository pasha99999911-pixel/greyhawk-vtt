import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LSS_SPELL_SLUGS, type SpellDto } from '@greyhawk/shared';
import { apiFetch } from '../lib/api';
import type { SpellsListResponse } from '../lib/compendiumApi';

async function fetchAllSpellHeaders(): Promise<SpellDto[]> {
  const first = await apiFetch<SpellsListResponse>('/api/compendium/spells?limit=200&offset=0');
  const all = [...first.items];
  const total = first.total;
  const offsets: number[] = [];
  for (let offset = 200; offset < total && offset < 2400; offset += 200) {
    offsets.push(offset);
  }
  if (offsets.length > 0) {
    const pages = await Promise.all(
      offsets.map((offset) => apiFetch<SpellsListResponse>(`/api/compendium/spells?limit=200&offset=${offset}`))
    );
    for (const page of pages) {
      all.push(...page.items);
    }
  }
  return all;
}

export function useSpellIndex() {
  const query = useQuery({
    queryKey: ['compendium', 'spells', 'index'],
    queryFn: fetchAllSpellHeaders,
    staleTime: 10 * 60_000
  });

  return useMemo(() => {
    const spellIndex = new Map<string, string>();
    const spellsByLowerName = new Map<string, SpellDto>();

    for (const [, entry] of Object.entries(LSS_SPELL_SLUGS.bySlug)) {
      const [ru, en] = entry;
      if (ru) spellIndex.set(ru.toLowerCase(), ru);
      if (en) spellIndex.set(en.toLowerCase(), ru || en);
    }

    if (query.data) {
      for (const sp of query.data) {
        if (sp.name) {
          const lower = sp.name.toLowerCase();
          spellIndex.set(lower, sp.name);
          spellsByLowerName.set(lower, sp);
        }
        if (sp.nameEn) {
          const lowerEn = sp.nameEn.toLowerCase();
          spellIndex.set(lowerEn, sp.name || sp.nameEn);
          spellsByLowerName.set(lowerEn, sp);
        }
      }
    }

    return {
      spellIndex,
      spellsByLowerName,
      isLoading: query.isLoading
    };
  }, [query.data, query.isLoading]);
}
