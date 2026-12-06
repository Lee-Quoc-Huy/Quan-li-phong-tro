# Triển khai Google Sheets cho chủ trọ

1. Mở **SQL Editor** của dự án Supabase đang dùng và chạy toàn bộ [google_sheets.sql](./google_sheets.sql). Migration dùng các bảng hiện có và có thể chạy lại.
2. Deploy mã mới trên **Render Web Service** của dự án. Dùng biến `ADMIN_DATABASE_URL` đang phục vụ đăng nhập. Cấu hình Google Sheets được lưu riêng theo từng chủ trọ.
3. Đăng nhập chủ trọ, vào **Giá & Thông báo → Google Sheet của chủ trọ**. Tạo tệp Google Sheet riêng tư, chọn **Tạo mã** trên web và làm theo hướng dẫn trong màn hình.
4. Trong Apps Script của tệp, dán mã từ web rồi thêm hai thuộc tính tập lệnh. Đặt `WLDT_SHEET_ID` bằng ID của tệp và `WLDT_KEY` bằng mã vừa tạo. Nếu sửa ứng dụng web Apps Script đã triển khai, tạo phiên bản triển khai mới để URL `/exec` dùng mã mới. [Tài liệu Apps Script](https://developers.google.com/apps-script/guides/web)
5. Dán URL `/exec` vào web, bấm **Kiểm tra kết nối**, chọn phạm vi dãy trọ rồi **Lưu kết nối**. Dùng **Đồng bộ ngay** để kiểm tra bốn tab. Nếu một lần đồng bộ đang chạy, theo dõi trạng thái trong màn hình.

### Sử dụng

- Tab **WLDT · Khách đang thuê** có ngày sinh và số CCCD đầy đủ khi khách đã lưu hồ sơ. Giữ tệp ở chế độ chia sẻ hạn chế. Khi số CCCD đã được đưa vào lượt xuất, khách cần liên hệ quản trị viên nếu quên mật khẩu.
- Với Sheet đã kết nối, thay mã Apps Script bằng mã mới trên web. Vào **Triển khai → Quản lý bản triển khai → Chỉnh sửa → Phiên bản mới → Triển khai** để giữ URL và mã kết nối cũ. Sau đó bấm **Đồng bộ ngay** để nhận hai cột mới.
- Tab **WLDT · Phòng**, **WLDT · Khách đang thuê**, **WLDT · Hợp đồng** và **WLDT · Hóa đơn** có bộ lọc theo cột. Hóa đơn có cột sản lượng và tiền điện nước, nếu hóa đơn đã lưu các số liệu đó.
- Dữ liệu trong bốn tab được cập nhật từ Supabase. Hãy tạo tab riêng để giữ ghi chú hoặc công thức của bạn. Ngắt kết nối sẽ dừng các lượt gửi mới. Dữ liệu đã xuất nằm trong tệp Google Sheet của chủ trọ.
- Chủ trọ từng dùng bản webhook cũ cần kết nối lại bằng mã Apps Script mới. Nếu một tab cùng tên đã tồn tại, hãy đổi tên tab cũ để giữ nội dung.
- Máy chủ gom thay đổi để đồng bộ. Hàng chờ nằm trong Supabase và tiếp tục xử lý khi Render hoạt động lại. Render Free tạm dừng máy chủ sau 15 phút không có lưu lượng đến. [Giới hạn Render Free](https://render.com/docs/free#spinning-down-on-idle)
