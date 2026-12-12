"use client";

import { useCallback, useSyncExternalStore } from "react";

const STORAGE_KEY = "devpulse-favorite-models";
const EMPTY_FAVORITES: string[] = [];

let cachedRaw: string | null | undefined;
let cachedFavorites: string[] = EMPTY_FAVORITES;

function parseFavorites(raw: string | null): string[] {
  if (!raw) return EMPTY_FAVORITES;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((value): value is string => typeof value === "string")
      : EMPTY_FAVORITES;
  } catch {
    return EMPTY_FAVORITES;
  }
}

function readFavorites(): string[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (cachedRaw === raw) return cachedFavorites;
  cachedRaw = raw;
  cachedFavorites = parseFavorites(raw);
  return cachedFavorites;
}

function subscribe(onStoreChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) onStoreChange();
  };
  const onCustom = () => onStoreChange();
  window.addEventListener("storage", onStorage);
  window.addEventListener(STORAGE_KEY, onCustom);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(STORAGE_KEY, onCustom);
  };
}

function getServerSnapshot(): string[] {
  return EMPTY_FAVORITES;
}

/** Favoritos de modelos persistidos en `localStorage` (solo navegador, sin cuenta). */
export function useFavoriteModels() {
  const favorites = useSyncExternalStore(subscribe, readFavorites, getServerSnapshot);

  const toggle = useCallback((modelId: string) => {
    const current = readFavorites();
    const next = current.includes(modelId)
      ? current.filter((id) => id !== modelId)
      : [...current, modelId];
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Sin `localStorage` disponible: favoritos solo en memoria.
    }
    cachedRaw = JSON.stringify(next);
    cachedFavorites = next;
    window.dispatchEvent(new CustomEvent(STORAGE_KEY, { detail: next }));
  }, []);

  const isFavorite = useCallback((modelId: string) => favorites.includes(modelId), [favorites]);

  return { favorites, toggle, isFavorite };
}
