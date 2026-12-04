# Cập nhật chức năng quản trị

1. Dùng cơ sở dữ liệu có bảng nghiệp vụ của dự án và đã chạy `rental_viewings.sql`. File này tạo liên kết Auth và các bảng lịch xem, hồ sơ chờ duyệt. Với môi trường mới, xem [hướng dẫn lịch xem và liên kết admin](DEPLOY_RENTAL_VIEWINGS.md).
2. Trên **Supabase → SQL Editor → New query**, dán và chạy [admin_operations.sql](admin_operations.sql). Script cài đặt các hàm và cột cần thiết. Dữ liệu nghiệp vụ chỉ bị xóa khi admin đã xác thực gọi thao tác xóa.
3. Triển khai mã frontend cùng phiên bản. Đăng nhập bằng email của tài khoản **Supabase Authentication** đã xác minh và liên kết với hồ sơ có vai trò `admin` trong `rental_private.accounts`.
4. Kiểm thử bằng chủ trọ và khách thuê giả lập trên một dự án thử. Sau khi khóa, mở khóa hoặc xóa, tải lại trang và đối chiếu **Table Editor** và **Authentication → Users**. Thử xóa hàng loạt trên bản thử, rồi xác nhận các tài khoản quản trị viên vẫn đăng nhập được.

### Phạm vi và cấu hình

- Xóa một chủ trọ dọn dữ liệu thuộc dãy và gỡ liên kết phòng của khách thuê. Tài khoản khách thuê vẫn tồn tại để họ có thể tìm dãy khác.
- Xóa tất cả trừ Admin dọn các bảng nghiệp vụ của ứng dụng, hồ sơ chờ duyệt, lịch xem, thông báo và các tài khoản Auth đã xác định thuộc luồng chủ trọ hoặc khách thuê. Tài khoản Auth ngoài ứng dụng và các quản trị viên được giữ lại.
- Xóa URL ảnh trong Supabase không xóa tệp vật lý trong Cloudinary. Việc dọn Media Library là thao tác riêng.
- Các RPC dùng quyền từ phiên Supabase Auth. Giữ nguyên biến kết nối hiện có trên Render. Luồng này không cần Edge Function hay khóa `service_role` trên frontend.
- Các policy truy cập trực tiếp của schema cũ là một phần riêng của hệ thống. Migration giữ quyền đọc/ghi cũ mà các màn chủ trọ và khách thuê đang dựa vào, đồng thời bảo vệ hai cột mới dành cho admin. Các bảng phụ được tạo mới trên schema cũ nhất có RLS bật và cần chính sách riêng nếu muốn dùng qua Data API ngoài các RPC mới.
