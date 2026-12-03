# Triển khai trang tìm dãy trọ

## 1. Supabase

1. Mở dự án Supabase đang dùng cho web. Chọn **SQL Editor → New query**.
2. Dán toàn bộ [public_rental_feed.sql](public_rental_feed.sql) và bấm **Run**. Với dự án Supabase mới, chạy [supabase_schema.sql](supabase_schema.sql) để tạo schema trước, rồi mới chạy bản cập nhật này.
3. Có thể chạy `select * from public.tim_day_tro();` để kiểm tra kết quả. Nếu chưa có dãy nào, kiểm tra mã dãy `ma_khu`, mã chủ trọ `ma_chu_tro` và trạng thái `active` của chủ trọ. Phòng phải có cùng mã dãy và mã chủ trọ trong bảng `phong`. Dữ liệu phí đọc từ mã điện/nước theo chủ trọ trong bảng `dich_vu`. Nếu chưa có đơn giá, vào trang biểu phí và lưu lại từ tài khoản chủ trọ.
4. Lấy **Project URL** và **Publishable key** (hoặc khóa `anon` cũ) từ mục **Connect** của dự án. Khóa `service_role` và secret key chỉ dành cho máy chủ, tuyệt đối tránh đặt chúng trong biến `VITE_*`. [Tài liệu khóa Supabase](https://supabase.com/docs/guides/api/api-keys)

SQL thêm cột ảnh bìa và hai hàm đọc thông tin công khai. Hai hàm chạy theo quyền người gọi và chỉ trả các trường dùng cho feed. Schema gốc vẫn có policy `Anon public access …` cho phép đọc/ghi rộng trên các bảng nghiệp vụ qua Data API. Bản cập nhật giữ nguyên policy vì luồng đăng nhập và quản lý hiện tại đang dựa vào chúng. Cần xử lý quyền truy cập trực tiếp vào các bảng trước khi đưa dữ liệu cá nhân thật lên hệ thống dùng chung. Mỗi tài khoản chủ trọ tiếp tục quản lý một dãy trong màn hình hiện tại.

## 2. Cloudinary

1. Trong **Cloudinary Console**, lấy **Cloud name** của Product Environment đang dùng.
2. Vào **Settings → Upload → Upload presets**. Dùng preset ảnh phòng hiện có hoặc tạo preset riêng ở chế độ **Unsigned**, giới hạn định dạng `jpg,jpeg,png,webp`, bật **Disallow public ID**. Có thể đặt thư mục quản lý ảnh và dùng incoming transformation để giới hạn ảnh đầu vào khoảng 1600 px, cùng bỏ metadata nếu cần. [Tài liệu upload preset](https://cloudinary.com/documentation/upload_presets)
3. Giữ tên preset và Cloud name để điền ở bước Render. Preset unsigned xuất hiện trong mã trình duyệt, nên giới hạn kích thước ở giao diện không thay cho cấu hình preset. API Secret không được dùng trong luồng này.
4. Cloudinary lưu tệp, Supabase lưu URL ảnh bìa trong `khu_tro.anh_bia_url` và URL ảnh phòng trong `phong.chi_tiet.imageUrls`. Số lượng ảnh thực tế tùy kích thước, lượt tải và xử lý ảnh. Kiểm tra **Usage** trong Cloudinary để theo dõi dung lượng và băng thông. [Cách tính credits của Cloudinary](https://cloudinary.com/documentation/developer_onboarding_faq_credits)

## 3. GitHub → Render

1. Đưa phiên bản này lên nhánh mà dịch vụ Render đang theo dõi. Trên Render mở dịch vụ web, kiểm tra repo và **Branch** trong phần **Settings**.
2. Trong **Environment**, thêm hoặc kiểm tra các biến sau:

   | Biến | Giá trị |
   | --- | --- |
   | `VITE_SUPABASE_URL` | URL dự án Supabase |
   | `VITE_SUPABASE_ANON_KEY` | Publishable key hoặc khóa anon của dự án |
   | `VITE_CLOUDINARY_CLOUD_NAME` | Cloud name |
   | `VITE_CLOUDINARY_ROOM_UPLOAD_PRESET` | Tên preset unsigned |

3. Giữ lệnh build `npm install && npm run build` và lệnh chạy `npm start` nếu đang dùng web service như [render.yaml](../render.yaml). Chọn **Save, rebuild, and deploy** để Vite đóng gói các biến mới khi build. [Hướng dẫn biến môi trường Render](https://render.com/docs/configure-environment-variables)
4. Đăng nhập tài khoản chủ trọ → mở mục **Biểu phí** → đặt tên, địa chỉ, điện/nước, chọn ảnh bìa và lưu. Thêm phòng bằng mục **Phòng trọ** hiện có. Mở web bằng cửa sổ riêng tư để kiểm tra thẻ dãy, giá, Google Maps và các tab của bảng phòng. Tệp ảnh đã gỡ khỏi dãy hoặc phòng có thể được quản lý trong Cloudinary Media Library.

Trên phiên bản dùng Firestore cho quản lý nội bộ, nếu phòng cũ từng chỉ lưu bên Firestore hoặc có trạng thái cũ trong Supabase, mở **Phòng trọ → Chỉnh sửa → Lưu thay đổi** cho phòng đó để cập nhật bản ghi công khai trong Supabase. Đối chiếu các phòng đã xóa từ trước khi có tính năng này nếu chúng vẫn còn bản ghi cũ trong Supabase. Bản cập nhật SQL không tự đồng bộ dữ liệu giữa hai hệ thống.
