CREATE TYPE "public"."live_game_leaderboard" AS ENUM('off', 'top5', 'full');--> statement-breakpoint
CREATE TYPE "public"."live_game_status" AS ENUM('lobby', 'playing', 'ended');--> statement-breakpoint
CREATE TABLE "live_game_commits" (
	"round_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"option_id" text NOT NULL,
	"auto" boolean NOT NULL,
	"committed_at" timestamp with time zone NOT NULL,
	"changes" smallint DEFAULT 0 NOT NULL,
	"correct" boolean,
	"points" integer,
	CONSTRAINT "live_game_commits_round_id_user_id_pk" PRIMARY KEY("round_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "live_game_players" (
	"game_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"display_name" text NOT NULL,
	"joined_at" timestamp with time zone NOT NULL,
	CONSTRAINT "live_game_players_game_id_user_id_pk" PRIMARY KEY("game_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "live_game_rounds" (
	"id" uuid PRIMARY KEY NOT NULL,
	"game_id" uuid NOT NULL,
	"ordinal" smallint NOT NULL,
	"exam_item_id" uuid NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"round_ms" integer NOT NULL,
	"deadline" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"revealed_at" timestamp with time zone,
	CONSTRAINT "live_game_rounds_ordinal_uq" UNIQUE("game_id","ordinal")
);
--> statement-breakpoint
CREATE TABLE "live_games" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"exam_id" uuid NOT NULL,
	"code" text NOT NULL,
	"status" "live_game_status" DEFAULT 'lobby' NOT NULL,
	"round_seconds" smallint NOT NULL,
	"leaderboard" "live_game_leaderboard" DEFAULT 'top5' NOT NULL,
	"item_ids" uuid[] NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	CONSTRAINT "live_games_code_ck" CHECK ("live_games"."code" ~ '^[0-9]{6}$'),
	CONSTRAINT "live_games_round_seconds_ck" CHECK ("live_games"."round_seconds" between 5 and 120)
);
--> statement-breakpoint
ALTER TABLE "live_game_commits" ADD CONSTRAINT "live_game_commits_round_id_live_game_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."live_game_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_game_commits" ADD CONSTRAINT "live_game_commits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_game_players" ADD CONSTRAINT "live_game_players_game_id_live_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."live_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_game_players" ADD CONSTRAINT "live_game_players_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_game_rounds" ADD CONSTRAINT "live_game_rounds_game_id_live_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."live_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_game_rounds" ADD CONSTRAINT "live_game_rounds_exam_item_id_exam_items_id_fk" FOREIGN KEY ("exam_item_id") REFERENCES "public"."exam_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_games" ADD CONSTRAINT "live_games_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_games" ADD CONSTRAINT "live_games_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "live_games_open_code_uq" ON "live_games" USING btree ("code") WHERE "live_games"."status" <> 'ended';--> statement-breakpoint
CREATE INDEX "live_games_owner_idx" ON "live_games" USING btree ("owner_id","created_at");