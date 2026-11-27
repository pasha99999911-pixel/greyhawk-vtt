import { describe, expect, it } from 'vitest';
import { canAccessTab, canViewItem, DEFAULT_PERMISSIONS } from '../rules/access.js';

describe('access rules parity with v2', () => {
  it('hides hidden items from guests and players, allows selected account only', () => {
    const vasya = { id: 'acc_vasya', role: 'player' as const, permissions: DEFAULT_PERMISSIONS };
    const petya = { id: 'acc_petya', role: 'player' as const, permissions: DEFAULT_PERMISSIONS };

    expect(canViewItem({ access: { mode: 'hidden', accounts: [] } }, vasya, false)).toBe(false);
    expect(canViewItem({ access: { mode: 'hidden', accounts: [] } }, null, true)).toBe(true);
    expect(canViewItem({ access: { mode: 'selected', accounts: ['acc_vasya'] } }, vasya, false)).toBe(true);
    expect(canViewItem({ access: { mode: 'selected', accounts: ['acc_vasya'] } }, petya, false)).toBe(false);
    expect(canViewItem({ access: { mode: 'selected', accounts: ['acc_vasya'] } }, null, false)).toBe(false);
  });

  it('respects guest vs account tab permissions', () => {
    expect(canAccessTab('calendar', null, false)).toBe(false);
    expect(canAccessTab('map', null, false)).toBe(true);
    expect(canAccessTab('sheet', null, false)).toBe(false);
    const acc = {
      id: 'acc_1',
      role: 'player' as const,
      permissions: { ...DEFAULT_PERMISSIONS, tabs: { ...DEFAULT_PERMISSIONS.tabs, calendar: true } }
    };
    expect(canAccessTab('calendar', acc, false)).toBe(true);
    expect(canAccessTab('sheet', acc, false)).toBe(true);
  });
});
