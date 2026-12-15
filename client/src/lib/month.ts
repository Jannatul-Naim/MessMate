import { useCallback, useMemo } from 'react';
import { api } from './api';
import type { MonthData } from './types';
import { useApi } from './useApi';

export function mealKey(userId: number, date: string) {
  return `${userId}|${date}`;
}

/** Loads a month's data and provides helpers shared by Home, Meals and Bazar. */
export function useMonthData(month: string) {
  const res = useApi<MonthData>(`/flat/months/${month}`);
  const data = res.data?.month === month ? res.data : undefined;
  const { mutate, reload } = res;

  const names = useMemo(
    () => new Map((data?.participants ?? []).map((p) => [p.userId, p.name])),
    [data?.participants],
  );
  const mealMap = useMemo(
    () => new Map((data?.meals ?? []).map((m) => [mealKey(m.userId, m.date), m.count])),
    [data?.meals],
  );

  /** Optimistically sets meal counts, then saves; reverts by reloading on failure. */
  const setMeals = useCallback(
    async (entries: { userId: number; date: string; count: number }[]) => {
      mutate((d) => {
        const map = new Map(d.meals.map((m) => [mealKey(m.userId, m.date), m]));
        for (const e of entries) map.set(mealKey(e.userId, e.date), e);
        return { ...d, meals: [...map.values()] };
      });
      try {
        await api.put(`/flat/months/${month}/meals`, { entries });
      } finally {
        reload(); // refresh totals and meal rate (or revert on error)
      }
    },
    [month, mutate, reload],
  );

  return {
    data,
    error: res.error,
    loading: res.loading,
    reload,
    nameOf: (id: number | null) => (id === null ? 'Mess fund' : (names.get(id) ?? 'Former member')),
    mealOf: (userId: number, date: string) => mealMap.get(mealKey(userId, date)) ?? 0,
    setMeals,
  };
}
