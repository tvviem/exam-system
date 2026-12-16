ALTER TABLE "live_game_rounds" ADD COLUMN "statement" smallint;--> statement-breakpoint
ALTER TABLE "live_games" ADD COLUMN "rounds_plan" jsonb;--> statement-breakpoint
UPDATE "live_games" SET "rounds_plan" = coalesce(
  (SELECT jsonb_agg(jsonb_build_object('itemId', x.id) ORDER BY x.ord) FROM unnest("item_ids") WITH ORDINALITY AS x(id, ord)),
  '[]'::jsonb
);--> statement-breakpoint
ALTER TABLE "live_games" ALTER COLUMN "rounds_plan" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "live_games" DROP COLUMN "item_ids";
