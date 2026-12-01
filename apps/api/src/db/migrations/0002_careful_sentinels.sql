CREATE TABLE "campaign_plot_store" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"sessions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"quests" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
