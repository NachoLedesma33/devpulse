"use client";

import { Star } from "lucide-react";

import { cn } from "@/lib/utils";

import { useFavoriteModels } from "./use-favorite-models";

export function FavoriteModelButton({
  modelId,
  modelName,
}: {
  modelId: string;
  modelName: string;
}) {
  const { isFavorite, toggle } = useFavoriteModels();
  const favorite = isFavorite(modelId);

  return (
    <button
      type="button"
      onClick={() => toggle(modelId)}
      aria-pressed={favorite}
      aria-label={
        favorite ? `Quitar ${modelName} de favoritos` : `Agregar ${modelName} a favoritos`
      }
      title={favorite ? "Quitar de favoritos" : "Agregar a favoritos"}
      className={cn(
        "text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring inline-flex size-8 items-center justify-center rounded-md transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:outline-none",
        favorite && "text-primary",
      )}
    >
      <Star aria-hidden="true" className={cn("size-4", favorite && "fill-current")} />
    </button>
  );
}
