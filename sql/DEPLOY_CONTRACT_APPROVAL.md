# Triển khai xác nhận hợp đồng thuê

Áp dụng cho bản web và máy chủ đi cùng tính năng. Dùng project Supabase đã chạy `admin_operations.sql` và `account_login.sql`.

1. Triển khai mã mới lên Web Service Node và giao diện. Nếu giao diện chạy trên Static Site, giữ quy tắc `/api/*` trỏ về Web Service Node.
2. Khi xác nhận máy chủ mới đã Live, chạy toàn bộ `contract_approval.sql` trong Supabase SQL Editor để khóa truy cập trực tiếp vào bảng hợp đồng và điền mã chủ trọ còn thiếu từ bảng phòng. Các hợp đồng đang hiệu lực được giữ lại.
3. Thử gán một phòng trống cho khách thuê thử. Trong **Khách thuê & Hợp đồng**, mở **Bổ sung và xác nhận**. Trước xác nhận, khách chưa thấy hợp đồng. Sau xác nhận, khách tải lại web, vào **Hợp đồng thuê** và thử tải Word.
4. Dùng dữ liệu thử để kiểm tra chủ trọ thứ hai và khách thuê thứ hai không đọc được hợp đồng của tài khoản thử qua API mới.

Hai bên có thể lưu ngày sinh, thông tin cấp CCCD và thường trú ở **Cài đặt hồ sơ → Hồ sơ dùng cho hợp đồng**. Chỉ chủ trọ có bản nháp tương ứng với yêu cầu gửi mã trọ đã xác thực mới nhận được dữ liệu điền sẵn của khách. Với yêu cầu cũ, chủ trọ nhập các trường còn thiếu trực tiếp trong bản nháp. Chủ trọ cần lưu địa chỉ và đơn giá điện nước của dãy trọ. Có thể nhập đường dẫn ảnh vào ghi chú bàn giao. Hợp đồng Word giữ phần ký của hai bên theo mẫu.

Migration này chỉ giới hạn quyền truy cập bảng hợp đồng. Các bảng hồ sơ và nghiệp vụ đời cũ vẫn cần được rà soát quyền riêng trước khi mở rộng dữ liệu cá nhân trên toàn hệ thống.
