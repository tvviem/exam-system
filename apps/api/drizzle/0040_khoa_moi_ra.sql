CREATE TABLE "live_game_bans" (
	"game_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"banned_at" timestamp with time zone NOT NULL,
	CONSTRAINT "live_game_bans_game_id_user_id_pk" PRIMARY KEY("game_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "live_games" ADD COLUMN "locked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "live_games" ADD COLUMN "lock_on_start" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "live_game_bans" ADD CONSTRAINT "live_game_bans_game_id_live_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."live_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_game_bans" ADD CONSTRAINT "live_game_bans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;