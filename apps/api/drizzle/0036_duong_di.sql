CREATE TABLE "live_game_moves" (
	"round_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"at_ms" integer NOT NULL,
	"option_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "live_game_moves" ADD CONSTRAINT "live_game_moves_round_id_live_game_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."live_game_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_game_moves" ADD CONSTRAINT "live_game_moves_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "live_game_moves_round_idx" ON "live_game_moves" USING btree ("round_id","at_ms");