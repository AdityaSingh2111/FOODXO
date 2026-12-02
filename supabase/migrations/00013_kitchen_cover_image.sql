-- 00013_kitchen_cover_image.sql
-- Adds optional public kitchen cover image URL column to public.kitchens.
-- Populated automatically on AAL2 admin approval (when opted in) or via chef dashboard upload,
-- using sanitized public R2 CDN objects under kitchens/<kitchenId>/cover/ (never private kyc/ paths).

ALTER TABLE public.kitchens
  ADD COLUMN IF NOT EXISTS cover_image_url TEXT;

ALTER TABLE public.kitchens
  DROP CONSTRAINT IF EXISTS chk_kitchens_cover_image_url;

ALTER TABLE public.kitchens
  ADD CONSTRAINT chk_kitchens_cover_image_url
  CHECK (
    cover_image_url IS NULL
    OR (
      cover_image_url ~* '^https://'
      AND position('/kyc/' in lower(cover_image_url)) = 0
      AND char_length(btrim(cover_image_url)) <= 500
    )
  );
