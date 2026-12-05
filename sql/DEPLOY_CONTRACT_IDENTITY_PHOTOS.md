# Triển khai hồ sơ hợp đồng và ảnh CCCD

1. Chạy `contract_approval.sql` nếu chưa cài phần hợp đồng. Sau đó chạy lại toàn bộ `contract_identity_photos.sql` trong Supabase SQL Editor. Bản cập nhật tạo bảng riêng để lưu ảnh.
2. Triển khai mã mới cho Web Service. Ảnh mới dùng kết nối `ADMIN_DATABASE_URL` có sẵn của web. Nếu giao diện là Static Site, giữ rewrite `/api/*` sang Web Service.
3. Trong **Cài đặt hồ sơ**, chọn hoặc chụp từng mặt. Ảnh được lưu ngay và có thể xem lại, thay hoặc xóa tại đây.

Nếu trước đây đã tải ảnh vào bucket `contract-identity`, giữ `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` để xem ảnh cũ. Sau khi tải ảnh mới, bản lưu trong bảng riêng được dùng để hiển thị. Xóa tài khoản cũng xóa ảnh lưu trong bảng. Các tệp cũ còn trong bucket có thể được dọn riêng theo thư mục SHA-256 của mã hồ sơ.

Chỉ tài khoản sở hữu được xem ảnh. Tài khoản từng lưu ảnh cần quản trị viên hỗ trợ khi quên mật khẩu.
