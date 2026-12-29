const db = require('../db');
const multer = require('multer');
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

// آپلود توی حافظه (نه مستقیم دیسک) چون قراره با sharp کوچیک/فشرده بشه — همینم مشکل عکس‌های حجیم موبایل رو حل می‌کنه
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } }); // تا ۲۰ مگابایت قبل از پردازش قبول می‌شه

// لیست عکس‌های گالری صفحه اصلی (عمومی)
const getAll = async (req, res) => {
  try {
    const rows = await db('hero_images').orderBy(['sort_order', 'created_at']);
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// افزودن عکس جدید — با sharp فشرده و کوچیک می‌شه تا سایت کند نشه
const add = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'هیچ عکسی ارسال نشد.' });

    const filename = `${Date.now()}.jpg`;
    const outPath = path.join(__dirname, '..', 'uploads', 'hero', filename);

    await sharp(req.file.buffer)
      .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }) // بزرگتر از ۱۶۰۰px لازم نیست، ولی کوچیکتر رو دست نمی‌زنه
      .jpeg({ quality: 82 })
      .toFile(outPath);

    const image_path = `/uploads/hero/${filename}`;
    const [row] = await db('hero_images')
      .insert({ image_path })
      .returning('id');
    res.status(201).json({ id: row.id, image_path });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور در پردازش عکس.' }); }
};

// حذف عکس
const remove = async (req, res) => {
  try {
    const row = await db('hero_images')
      .select('image_path')
      .where({ id: req.params.id })
      .first();
    if (!row) return res.status(404).json({ message: 'عکس یافت نشد.' });

    await db('hero_images').where({ id: req.params.id }).del();

    const filePath = path.join(__dirname, '..', row.image_path);
    fs.unlink(filePath, () => {}); // اگه فایل نبود مهم نیست، فقط بی‌صدا رد شو

    res.json({ message: 'عکس حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

module.exports = { getAll, add, remove, upload };
