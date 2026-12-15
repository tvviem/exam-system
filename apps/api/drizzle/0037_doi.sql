ALTER TABLE "live_game_players" ADD COLUMN "team" smallint;--> statement-breakpoint
ALTER TABLE "live_games" ADD COLUMN "teams" smallint;--> statement-breakpoint
ALTER TABLE "live_games" ADD CONSTRAINT "live_games_teams_ck" CHECK ("live_games"."teams" is null or "live_games"."teams" between 2 and 6);