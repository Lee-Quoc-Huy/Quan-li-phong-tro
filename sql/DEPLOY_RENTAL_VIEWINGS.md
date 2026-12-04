# Lịch xem phòng và duyệt chủ trọ

Luồng hiện tại dùng [đăng nhập bằng email đối chiếu với SQL](DEPLOY_ACCOUNT_LOGIN.md). Các bước tạo và liên kết Supabase Auth bên dưới chỉ áp dụng cho bản triển khai cũ.

1. Trong Supabase → SQL Editor, chạy `public_rental_feed.sql` nếu chưa có, sau đó chạy [rental_viewings.sql](rental_viewings.sql). Không thêm schema `rental_private` vào danh sách API được công khai.
2. Trong **Authentication → Providers → Email**, bật đăng ký qua email và xác minh email. Trong **Authentication → URL Configuration**, đặt Site URL là tên miền Render và thêm địa chỉ chạy thử cục bộ vào Redirect URLs nếu cần. Tài khoản mới dùng email để đăng nhập. Hồ sơ chủ trọ vào hàng chờ sau khi email được xác minh và người dùng mở lại ứng dụng.
3. Với chủ trọ và khách thuê hiện có, dùng tài khoản Supabase Auth đã xác minh rồi liên kết thủ công trong SQL Editor. Điền UUID trong **Authentication → Users** và ID hồ sơ hiện có. Với admin, dùng [hướng dẫn đăng nhập bằng tên người dùng](DEPLOY_ADMIN_SQL_LOGIN.md).

   ```sql
   INSERT INTO rental_private.accounts (auth_id, profile_id, role)
   SELECT u.id, p.id, p.role
   FROM auth.users u
   CROSS JOIN public.profiles p
   WHERE u.id = 'UUID_TAI_KHOAN_AUTH'
     AND u.email_confirmed_at IS NOT NULL
     AND p.id = 'ID_HO_SO_CU'
     AND p.status = 'active'
     AND p.role IN ('landlord', 'tenant');
   ```

4. Dùng các biến Supabase frontend hiện có và build lại trên Render. Chỉ đưa publishable key hoặc anon key vào frontend. Chạy thêm [admin_operations.sql](admin_operations.sql) cho bản cập nhật quản trị. Chuông làm mới mỗi phút khi tab đang hiển thị.
5. Kiểm tra bằng ít nhất một tài khoản khách thuê, hai chủ trọ và một admin. Đặt lịch phòng trống, kiểm tra chỉ chủ trọ phụ trách thấy số điện thoại, thử duyệt hoặc đề xuất giờ mới và đối chiếu thông báo của khách. Đăng ký chủ trọ mới, xác minh email, kiểm tra admin thấy đầy đủ số điện thoại và tài khoản chỉ hoạt động sau khi duyệt.

Những tài khoản cũ chưa liên kết có thể dùng các mục cũ nhưng không truy cập được lịch hoặc hồ sơ duyệt. Đăng ký mới qua Auth không thu CCCD. Hai nhóm số điện thoại được lưu trong các bảng riêng của tính năng và không có trong API thẻ công khai. Schema cũ vẫn chứa các policy mở cho những bảng nghiệp vụ hiện tại, kể cả bản ghi hồ sơ người dùng. Cần xử lý quyền của schema cũ trước khi sử dụng dữ liệu cá nhân thật trên môi trường công khai. Không chạy lại schema gốc trên dữ liệu đang sử dụng chỉ để cài tính năng này.
