# Đăng nhập bằng email đối chiếu với SQL

1. Trong Supabase, dùng schema hiện có. Cài [public_rental_feed.sql](public_rental_feed.sql), [rental_viewings.sql](rental_viewings.sql) và [admin_operations.sql](admin_operations.sql) nếu chưa có. Chạy toàn bộ [account_login.sql](account_login.sql) sau cùng. Tránh chạy lại schema khởi tạo trên dữ liệu đang dùng.
2. Trong **Render → Web Service → Environment**, đặt `ADMIN_DATABASE_URL` bằng URI từ **Supabase → Connect → Session pooler** (cổng 5432, user `postgres.<project-ref>`). Dùng mật khẩu database tại vị trí được đánh dấu trong URI. Với production, tải chứng chỉ CA trong **Supabase → Database → Settings → SSL Configuration**, thêm file `supabase-ca.crt` vào **Render → Secret Files**, rồi đặt `ADMIN_DATABASE_CA_FILE=/etc/secrets/supabase-ca.crt`. Giữ các biến Vite hiện có. [Kết nối Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Secret Files trên Render](https://render.com/docs/configure-environment-variables)
3. Triển khai bản mới lên Render cùng lần bảo trì với migration. Mọi tài khoản đăng nhập bằng email và mật khẩu trên cùng một form. Các phiên cũ cần đăng nhập lại. Web Service chạy Node phục vụ các API này.

## Tài khoản cũ

- Tài khoản Supabase Auth đã xác minh và gắn đúng hồ sơ hoặc hồ sơ chờ duyệt có thể dùng lại mật khẩu hiện tại nếu mã băm bcrypt được hỗ trợ. Lần đăng nhập đúng đầu tiên sẽ lưu mã băm scrypt. Email trùng nhau không tự cấp quyền cho hồ sơ cũ.
- Nếu trước đây đã đặt mật khẩu admin bằng SQL, migration có thể chuyển mã băm để dùng với email của hồ sơ admin.
- Với admin chưa có mật khẩu SQL hoặc người dùng cũ không chuyển được, quản trị viên có quyền SQL Editor có thể tạo mật khẩu mới sau khi xác minh đúng người. Form **Quên mật khẩu** hướng người dùng liên hệ quản trị viên. Mọi hồ sơ `pending_approval` của chủ trọ tiếp tục chờ duyệt.

## Cấp hoặc đặt lại mật khẩu bằng PowerShell

Thay email và mã hồ sơ trong dòng cuối của khối `try`. `admin_root` là mã admin mặc định nếu hồ sơ đó tồn tại và đang hoạt động.

```powershell
$accountPassword = Read-Host 'Nhap mat khau (it nhat 12 ky tu)' -AsSecureString
$accountPasswordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($accountPassword)
try {
  $previousOutputEncoding = $OutputEncoding
  $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
  [Runtime.InteropServices.Marshal]::PtrToStringBSTR($accountPasswordPtr) | node scripts/account-password.mjs 'email-cua-ban@example.com' admin_root
} finally {
  $OutputEncoding = $previousOutputEncoding
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($accountPasswordPtr)
  $accountPassword.Dispose()
}
```

Dán SQL được in vào **Supabase → SQL Editor** và chạy. Kiểm tra email và mã hồ sơ trả về. Thao tác đặt lại sẽ thu hồi các phiên hiện có của hồ sơ đó. Giữ URI PostgreSQL, mật khẩu và mã băm ngoài GitHub.

Các bảng nghiệp vụ cũ vẫn có policy riêng. Migration bảo vệ thông tin đăng nhập và các RPC, nhưng không thay thế việc rà soát quyền đọc/ghi dữ liệu nghiệp vụ của các màn cũ trước khi dùng dữ liệu thật.
