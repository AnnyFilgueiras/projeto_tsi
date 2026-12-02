-- #183 backfill: candidates whose dish was rated after the approval become `cooked`, as a rating
-- saved from now on does. One-off exception to S8: a migration reads `progress_ratings` once;
-- module code never joins across modules.
-- `created_at` (server clock), not `rated_at` (device clock), is compared with `decided_at`
-- (server clock), so a skewed device clock cannot hide a rating or cook a later re-approval.
UPDATE "routine_suggestions" AS s
SET "status" = 'cooked'
WHERE s."status" = 'candidate'
  AND s."decided_at" IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM "progress_ratings" AS r
    WHERE r."user_id" = s."user_id"
      AND r."dish_id" = s."dish_id"
      AND r."created_at" > s."decided_at"
  );
