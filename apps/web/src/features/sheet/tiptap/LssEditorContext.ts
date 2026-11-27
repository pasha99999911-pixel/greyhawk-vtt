import { createContext, useContext } from 'react';
import type { DerivedSheet } from '@greyhawk/shared';

export interface LssEditorRuntimeContextValue {
  derived: DerivedSheet | null;
  readOnly: boolean;
  rollLabelPrefix?: string;
  onStepResource?: (resourceId: string, delta: number) => void;
  onRoll?: (formula: string, label?: string) => void;
  onSpellClick?: (spellName: string) => void;
}

const DEFAULT_CONTEXT: LssEditorRuntimeContextValue = {
  derived: null,
  readOnly: false
};

export const LssEditorContext = createContext<LssEditorRuntimeContextValue>(DEFAULT_CONTEXT);

export function useLssEditorContext(): LssEditorRuntimeContextValue {
  return useContext(LssEditorContext);
}
