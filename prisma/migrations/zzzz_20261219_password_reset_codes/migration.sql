ALTER TABLE "password_reset_tokens"
    ALTER COLUMN "token_hash" TYPE TEXT;

ALTER TABLE "password_reset_tokens"
    ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
