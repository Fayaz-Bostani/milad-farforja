# Backend - کارخانه میلاد فرفورژه

## نصب و راه‌اندازی

### ۱. نصب پکیج‌ها
```bash
npm install
```

### ۲. اتصال به Supabase PostgreSQL
```bash
cp .env.example .env
```
در داشبورد Supabase، از بخش **Connect → Session pooler** آدرس اتصال را بردار و مقدار `DATABASE_URL` در `.env` را با آن عوض کن. همچنین یک `JWT_SECRET` طولانی و تصادفی بگذار. فایل `.env` نباید به مخزن Git اضافه شود.

### ۳. ساخت جداول
از ریشهٔ پروژه اجرا کن:
```
node run-migrations.js
```
این دستور `database/schema.sql` و migrationهای PostgreSQL را روی Supabase اجرا می‌کند. برای دیتابیس MySQL قبلی، این کار جداول را می‌سازد اما داده‌های قبلی را منتقل نمی‌کند؛ داده‌ها باید جداگانه به PostgreSQL وارد شوند.

### ۴. اجرای سرور
```bash
# حالت توسعه (با nodemon)
npm run dev

# حالت عادی
npm start
```

سرور بعد از وصل شدن موفق به PostgreSQL روی `http://localhost:5000` اجرا می‌شود.

---

## ساختار API

| متد | مسیر | توضیح |
|-----|------|-------|
| POST | /api/auth/login | ورود |
| POST | /api/auth/register | ثبت‌نام |
| GET  | /api/auth/me | اطلاعات کاربر فعلی |
| GET  | /api/workers | لیست کارگران |
| GET  | /api/customers | لیست مشتریان |
| GET  | /api/products | لیست محصولات |
| GET  | /api/products/public | کاتالوگ عمومی (برای QR) |
| GET  | /api/orders | لیست سفارشات |
| GET  | /api/invoices | لیست فاکتورها |
| GET  | /api/finance/dashboard | داشبورد مالی |
| ... | ... | ... |

## سطح دسترسی

- **admin** → همه چیز
- **staff** → کارگران، مشتریان، سفارشات، محصولات، انبار
- **customer** → فقط محصولات و انبار
