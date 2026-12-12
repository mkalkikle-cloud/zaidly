-- D-48: server-generated secrets and job bookkeeping for zero-config hosts (Vercel).
CREATE TABLE "system_values" (
    "name" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_values_pkey" PRIMARY KEY ("name")
);
