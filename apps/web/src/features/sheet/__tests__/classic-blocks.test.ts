import { describe, expect, it } from 'vitest';
import { createBlankCharacter } from '@greyhawk/shared';
import {
  CLASSIC_BLOCKS,
  getClassicBlockDefaultTitle,
  getClassicBlocksByPage,
  getClassicBlockTitle,
  isClassicBlockHidden,
  resetClassicLayout,
  setClassicBlockTitle,
  toggleClassicBlock
} from '../classic/classicBlocks';

describe('classicBlocks registry & helpers', () => {
  it('registers blocks across all 4 classic pages with unique ids', () => {
    const ids = CLASSIC_BLOCKS.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(getClassicBlocksByPage(1).length).toBeGreaterThanOrEqual(4);
    expect(getClassicBlocksByPage(2).length).toBeGreaterThanOrEqual(4);
    expect(getClassicBlocksByPage(3).length).toBe(6);
    expect(getClassicBlocksByPage(4).length).toBeGreaterThanOrEqual(4);
  });

  it('returns edition-specific default title for personality block', () => {
    const pers = CLASSIC_BLOCKS.find((b) => b.id === 'personality');
    expect(pers).toBeDefined();
    expect(getClassicBlockDefaultTitle(pers!, '2024')).toBe('ПРЕДЫСТОРИЯ И ЛИЧНЫЕ КАЧЕСТВА');
    expect(getClassicBlockDefaultTitle(pers!, '2014')).toBe('ЧЕРТЫ ХАРАКТЕРА');
  });

  it('toggles block visibility and cleans up classicLayout when restored', () => {
    const char = createBlankCharacter();
    expect(isClassicBlockHidden(char, 'attacks')).toBe(false);

    const hiddenNow = toggleClassicBlock(char, 'attacks');
    expect(hiddenNow).toBe(true);
    expect(isClassicBlockHidden(char, 'attacks')).toBe(true);
    expect(char.lss.data.classicLayout?.hiddenBlocks).toEqual(['attacks']);

    toggleClassicBlock(char, 'feats');
    expect(isClassicBlockHidden(char, 'feats')).toBe(true);
    expect(char.lss.data.classicLayout?.hiddenBlocks).toEqual(['attacks', 'feats']);

    const stillHidden = toggleClassicBlock(char, 'attacks');
    expect(stillHidden).toBe(false);
    expect(isClassicBlockHidden(char, 'attacks')).toBe(false);
    expect(char.lss.data.classicLayout?.hiddenBlocks).toEqual(['feats']);

    toggleClassicBlock(char, 'feats');
    expect(isClassicBlockHidden(char, 'feats')).toBe(false);
    expect(char.lss.data.classicLayout).toBeUndefined();
  });

  it('sets, trims, falls back, and clears custom titles', () => {
    const char = createBlankCharacter();
    expect(getClassicBlockTitle(char, 'traits', 'УМЕНИЯ И СПОСОБНОСТИ')).toBe(
      'УМЕНИЯ И СПОСОБНОСТИ'
    );

    setClassicBlockTitle(char, 'traits', '  Классовые фичи  ');
    expect(getClassicBlockTitle(char, 'traits', 'УМЕНИЯ И СПОСОБНОСТИ')).toBe('Классовые фичи');
    expect(char.lss.data.classicLayout?.customTitles?.traits).toBe('Классовые фичи');

    // Blank string restores default and removes empty classicLayout
    setClassicBlockTitle(char, 'traits', '   ');
    expect(getClassicBlockTitle(char, 'traits', 'УМЕНИЯ И СПОСОБНОСТИ')).toBe(
      'УМЕНИЯ И СПОСОБНОСТИ'
    );
    expect(char.lss.data.classicLayout).toBeUndefined();
  });

  it('resets both hiddenBlocks and customTitles with resetClassicLayout', () => {
    const char = createBlankCharacter();
    toggleClassicBlock(char, 'attacks');
    toggleClassicBlock(char, 'portrait');
    setClassicBlockTitle(char, 'feats', 'Боевые приёмы');
    expect(char.lss.data.classicLayout).toBeDefined();

    resetClassicLayout(char);
    expect(char.lss.data.classicLayout).toBeUndefined();
    expect(isClassicBlockHidden(char, 'attacks')).toBe(false);
    expect(isClassicBlockHidden(char, 'portrait')).toBe(false);
    expect(getClassicBlockTitle(char, 'feats', 'ЧЕРТЫ')).toBe('ЧЕРТЫ');
  });
});
