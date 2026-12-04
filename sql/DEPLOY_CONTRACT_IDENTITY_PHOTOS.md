# Triển khai hồ sơ hợp đồng và ảnh CCCD

1. Chạy `contract_approval.sql` nếu chưa cài phần hợp đồng. Sau đó chạy `contract_identity_photos.sql` trong Supabase SQL Editor.
2. Trong **Environment** của Web Service Node, thêm `SUPABASE_URL` (URL HTTPS của đúng project) và `SUPABASE_SERVICE_ROLE_KEY` (khóa service_role của project). Các biến này chỉ dùng phía máy chủ. Giữ khóa ngoài GitHub và các biến `VITE_…`.
3. Triển khai mã mới cho Web Service và giao diện. Nếu giao diện là Static Site, giữ rewrite `/api/*` sang Web Service.
4. Thử với hai tài khoản giả và ảnh minh họa. Chủ tài khoản chụp hoặc chọn, thay và xóa ảnh của mình trong Cài đặt hồ sơ. Đăng nhập tài khoản khác và kiểm tra mục ảnh hiển thị đúng ảnh của tài khoản đó hoặc trạng thái trống.

Ảnh là tùy chọn. Máy chủ chỉ phục vụ ảnh của tài khoản đang đăng nhập và chỉ dùng bucket riêng tư. Các tài khoản đã lưu ảnh cần quản trị viên hỗ trợ khi quên mật khẩu vì luồng tự đặt lại bằng email và CCCD không áp dụng cho những tài khoản đó. Ảnh chưa được dọn tự động khi admin xóa tài khoản. Khi xóa tài khoản có ảnh, quản trị viên cần xóa thư mục ảnh tương ứng trong Storage theo SHA-256 của mã hồ sơ.
