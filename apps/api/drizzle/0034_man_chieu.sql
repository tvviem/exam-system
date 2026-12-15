ALTER TABLE "live_games" ADD COLUMN "fog" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "live_games" ADD COLUMN "anonymous" boolean DEFAULT false NOT NULL;