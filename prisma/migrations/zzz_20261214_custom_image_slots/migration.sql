-- Giới hạn 5 ảnh được kiểm tra cho từng lần gửi ở backend.
-- Giữ nguyên mọi ảnh cũ, bao gồm các bản cài từng lưu ảnh ở vị trí 0.
BEGIN;
ALTER TABLE "custom_order_images" DROP CONSTRAINT IF EXISTS "chk_custom_images_slot";
ALTER TABLE "custom_order_images" ADD CONSTRAINT "chk_custom_images_slot"
  CHECK ("sort_order" >= 0);
COMMIT;
