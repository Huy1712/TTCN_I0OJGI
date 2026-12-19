# Nail Atelier — Đặt lịch

## Chạy

1. PostgreSQL phát triển phải chạy và `.env` giữ nguyên.
2. Tạo Prisma Client: `npx prisma generate`.
3. Kiểm tra migration: `npx prisma migrate status`; chỉ deploy migration trên DB test đã xác minh.
4. Backend: `npm run dev`.
5. Frontend: `npm --prefix client run dev`.
6. Mở `/appointments`, đăng nhập bằng tài khoản Customer. Admin xem `/admin`, tab Lịch hẹn.

## API chính

- `GET /api/appointments/services`
- `GET /api/appointments/availability?serviceCode=CONSULT&from=YYYY-MM-DD&days=7`
- `POST /api/appointments/quote`
- `POST /api/appointments`
- `GET /api/appointments/my`
- `GET /api/appointments/:id`
- `PATCH /api/appointments/:id/cancel`
- `GET /api/admin/appointments`
- `PATCH /api/admin/appointments/:id/status`

Giá, nguồn mẫu, tồn kho, giờ và chủ lịch đều do Backend đọc từ PostgreSQL. Không gửi `userId` hoặc giá để thay thế phiên và dữ liệu DB.

## Kiểm thử

T01–T19 cần chạy trên PostgreSQL test riêng với hai Customer và một Admin. Không reset DB phát triển hiện tại. Kiểm tra riêng: quyền sở hữu, khóa slot, rollback, idempotency, tồn kho, phiếu thu và dashboard.
