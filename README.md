# Backend - کارخانه میلاد فرفورژه

This repository contains the Express/PostgreSQL backend. A separate Django 5.2 implementation is in [`milad-farforja-django/`](milad-farforja-django/README.md).

## Project layout

- `routes/index.js` groups the HTTP endpoints by API area.
- `controllers/` contains the request handlers, grouped by domain.
- `middleware/` contains authentication and role checks.
- `db.js` configures Knex.js for PostgreSQL; `database/` contains the schema and migrations.
- `tests/` contains automated unit tests for database configuration, utilities, and controllers (`npm test`).
- `milad-farforja-django/` is the standalone Django implementation.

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
npm run migrate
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

- **owner / admin** → مدیریت کاربران، کارگران، مشتریان، محصولات، سفارش‌ها، فاکتورها، مالی و انبار
- **staff** → پنل کارگر، یادداشت‌های اشتراکی و دسترسی فقط‌خواندنی به فهرست محصولات و موجودی محصولات آماده
- **customer** → حساب مشتری خودش، کاتالوگ، سفارش‌های خودش، فاکتورها و موجودی محصولات
