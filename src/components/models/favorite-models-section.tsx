"use client";

import Link from "next/link";

import { useFavoriteModels } from "./use-favorite-models";

/** Accesos rápidos a modelos favoritos presentes en los resultados actuales. */
export function FavoriteModelsSection({
  models,
}: {
  models: readonly { id: string; name: string }[];
}) {
  const { favorites } = useFavoriteModels();
  const byId = new Map(models.map((model) => [model.id, model.name]));
  const favoriteModels = favorites
    .map((id) => ({ id, name: byId.get(id) }))
    .filter((model): model is { id: string; name: string } => model.name !== undefined);
  const [firstFavorite, secondFavorite] = favoriteModels;

  if (favoriteModels.length === 0) return null;

  return (
    <section
      aria-labelledby="favorite-models-title"
      className="border-border bg-card mt-6 rounded-xl border px-4 py-3"
    >
      <h2 id="favorite-models-title" className="text-sm font-medium">
        Tus favoritos
      </h2>
      <ul className="mt-2 flex flex-wrap gap-2">
        {favoriteModels.map((model) => (
          <li key={model.id}>
            <Link
              className="border-border hover:bg-muted/50 focus-visible:ring-ring inline-block rounded-full border px-3 py-1 text-sm transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:outline-none"
              href={`/models/${model.id}`}
            >
              {model.name}
            </Link>
          </li>
        ))}
      </ul>
      {firstFavorite && secondFavorite ? (
        <Link
          className="text-primary focus-visible:ring-ring mt-3 inline-block rounded text-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:outline-none"
          href={`/models/compare?a=${encodeURIComponent(firstFavorite.id)}&b=${encodeURIComponent(secondFavorite.id)}`}
        >
          Comparar favoritos
        </Link>
      ) : null}
    </section>
  );
}
