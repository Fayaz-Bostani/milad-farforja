const multer = require('multer');
const db = require('../db');

// ============================================================
// یادداشت‌ها (ادمین، مالک، کارگر)
//  - هر کاربر یادداشت‌های خودش را می‌سازد، ویرایش و حذف می‌کند
//  - می‌شود یادداشت را برای ادمین/مالک/کارگرهای دیگر فرستاد (فقط خواندنی برای گیرنده)
//  - فایل‌ها داخل خود دیتابیس نگه داشته می‌شوند (با هر دیپلوی روی «رندر» پاک نمی‌شوند)
// ============================================================

const MAX_FILE = 5 * 1024 * 1024;         // ۵ مگابایت برای هر فایل
const MAX_FILES_PER_NOTE = 20;
const BLOCKED_EXT = ['exe', 'bat', 'cmd', 'com', 'msi', 'sh', 'js', 'vbs', 'ps1', 'scr', 'jar', 'php', 'dll', 'apk'];
const DEFAULT_RE = /^یادداشت شماره (\d+)$/;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE, files: 10 } });
const uploadFiles = (req, res, next) => {
  upload.array('files', 10)(req, res, err => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'حجم هر فایل حداکثر ۵ مگابایت است.' : 'خطا در بارگذاری فایل.';
      return res.status(400).json({ message: msg });
    }
    next();
  });
};

// multer اسم فایل فارسی را خراب می‌خواند؛ اینجا درستش می‌کنیم
const fixName = s => {
  try { const t = Buffer.from(String(s || ''), 'latin1').toString('utf8'); return t.includes('\uFFFD') ? String(s) : t; }
  catch (e) { return String(s || ''); }
};
const extOf = name => { const m = /\.([A-Za-z0-9]{1,8})$/.exec(name || ''); return m ? m[1].toLowerCase() : ''; };
const downloadName = (display, original) => {
  const ext = extOf(original);
  if (!ext) return display;
  return display.toLowerCase().endsWith('.' + ext) ? display : `${display}.${ext}`;
};

const nextDefaultTitle = async (userId, conn = db) => {
  const rows = await conn('notes')
    .select('title')
    .where({ user_id: userId })
    .andWhere('title', 'like', 'یادداشت شماره %');
  let max = 0;
  rows.forEach(r => { const m = DEFAULT_RE.exec(r.title); if (m) max = Math.max(max, parseInt(m[1], 10)); });
  return `یادداشت شماره ${max + 1}`;
};

// آیا این کاربر حق دیدن این یادداشت را دارد؟ (صاحب یا گیرنده)
const access = async (noteId, userId, conn = db) => {
  const note = await conn('notes').where({ id: noteId }).first();
  if (!note) return null;
  if (note.user_id === userId) return { note, mine: true };
  const share = await conn('note_shares')
    .select('id')
    .where({ note_id: noteId, user_id: userId })
    .first();
  return share ? { note, mine: false } : null;
};

// فقط کاربرانی که واقعاً می‌توانند گیرنده باشند
const validRecipients = async (ids, selfId, conn = db) => {
  const clean = [...new Set((ids || []).map(Number).filter(n => Number.isInteger(n) && n !== selfId))];
  if (!clean.length) return [];
  const rows = await conn('users')
    .select('id')
    .whereIn('id', clean)
    .whereIn('role', ['admin', 'owner', 'staff'])
    .where({ is_approved: true, is_active: true });
  return rows.map(r => r.id);
};

const syncShares = async (noteId, ids, conn = db) => {
  const cur = await conn('note_shares').select('user_id').where({ note_id: noteId });
  const have = cur.map(r => r.user_id);
  const toAdd = ids.filter(i => !have.includes(i));
  const toRemove = have.filter(i => !ids.includes(i));
  if (toRemove.length) {
    await conn('note_shares').where({ note_id: noteId }).whereIn('user_id', toRemove).del();
  }
  if (toAdd.length) {
    await conn('note_shares').insert(toAdd.map(uid => ({ note_id: noteId, user_id: uid })));
  }
};

const fileRow = f => ({
  id: f.id, display_name: f.display_name, original_name: f.original_name,
  size: f.size, mime_type: f.mime_type, download_name: downloadName(f.display_name, f.original_name),
});

// ---------- لیست‌ها
const listMine = async (req, res) => {
  try {
    const rows = await db('notes as n')
      .select(
        'n.id',
        'n.title',
        'n.created_at',
        'n.updated_at',
        db.raw('LEFT(n.body, 160) AS preview'),
        db('note_files as f').count('*').where('f.note_id', db.ref('n.id')).as('file_count'),
        db('note_shares as s').count('*').where('s.note_id', db.ref('n.id')).as('share_count')
      )
      .where('n.user_id', req.user.id)
      .orderBy([
        { column: 'n.updated_at', order: 'desc' },
        { column: 'n.id', order: 'desc' },
      ]);
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const listReceived = async (req, res) => {
  try {
    const rows = await db('note_shares as s')
      .join('notes as n', 'n.id', 's.note_id')
      .join('users as u', 'u.id', 'n.user_id')
      .select(
        'n.id',
        'n.title',
        'n.updated_at',
        db.raw('LEFT(n.body, 160) AS preview'),
        'u.name as from_name',
        's.is_read',
        's.shared_at',
        db('note_files as f').count('*').where('f.note_id', db.ref('n.id')).as('file_count')
      )
      .where('s.user_id', req.user.id)
      .orderBy([
        { column: 's.shared_at', order: 'desc' },
        { column: 's.id', order: 'desc' },
      ]);
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const unreadCount = async (req, res) => {
  try {
    const r = await db('note_shares')
      .where({ user_id: req.user.id, is_read: false })
      .count('* as c')
      .first();
    res.json({ count: r.c });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// فقط اسم و شناسه (بدون ایمیل و نقش)
const getRecipients = async (req, res) => {
  try {
    const rows = await db('users')
      .select('id', 'name')
      .whereIn('role', ['admin', 'owner', 'staff'])
      .where({ is_approved: true, is_active: true })
      .whereNot('id', req.user.id)
      .orderBy('name');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ---------- یک یادداشت
const getOne = async (req, res) => {
  try {
    const a = await access(req.params.id, req.user.id);
    if (!a) return res.status(404).json({ message: 'یادداشت پیدا نشد.' });

    const files = await db('note_files')
      .select('id', 'display_name', 'original_name', 'mime_type', 'size')
      .where({ note_id: a.note.id })
      .orderBy('id');

    const out = {
      note: {
        id: a.note.id,
        title: a.note.title,
        body: a.note.body || '',
        created_at: a.note.created_at,
        updated_at: a.note.updated_at,
        mine: a.mine,
      },
      files: files.map(fileRow),
    };

    if (a.mine) {
      out.shared_with = await db('note_shares as s')
        .join('users as u', 'u.id', 's.user_id')
        .select('u.id', 'u.name')
        .where('s.note_id', a.note.id)
        .orderBy('u.name');
    } else {
      const owner = await db('users').select('name').where({ id: a.note.user_id }).first();
      out.note.owner_name = owner ? owner.name : '';
      await db('note_shares')
        .where({ note_id: a.note.id, user_id: req.user.id })
        .update({ is_read: true });
    }
    res.json(out);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const create = async (req, res) => {
  try {
    const { title, body, share_with } = req.body;
    const created = await db.transaction(async (trx) => {
      const t = (title || '').trim() || await nextDefaultTitle(req.user.id, trx);
      const [row] = await trx('notes')
        .insert({
          user_id: req.user.id,
          title: t.slice(0, 200),
          body: body || null,
        })
        .returning('id');
      await syncShares(row.id, await validRecipients(share_with, req.user.id, trx), trx);
      return { id: row.id, title: t };
    });
    res.status(201).json(created);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const update = async (req, res) => {
  try {
    const a = await access(req.params.id, req.user.id);
    if (!a || !a.mine) return res.status(404).json({ message: 'یادداشت پیدا نشد.' });
    const { title, body, share_with } = req.body;

    const updatedTitle = await db.transaction(async (trx) => {
      let t = (title || '').trim();
      if (!t) t = DEFAULT_RE.test(a.note.title) ? a.note.title : await nextDefaultTitle(req.user.id, trx);
      await trx('notes')
        .where({ id: a.note.id })
        .update({ title: t.slice(0, 200), body: body || null });
      if (Array.isArray(share_with)) {
        await syncShares(a.note.id, await validRecipients(share_with, req.user.id, trx), trx);
      }
      return t;
    });
    res.json({ message: 'یادداشت ذخیره شد.', title: updatedTitle });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const remove = async (req, res) => {
  try {
    const a = await access(req.params.id, req.user.id);
    if (!a || !a.mine) return res.status(404).json({ message: 'یادداشت پیدا نشد.' });
    await db.transaction(async (trx) => {
      await trx('note_files').where({ note_id: a.note.id }).del();
      await trx('note_shares').where({ note_id: a.note.id }).del();
      await trx('notes').where({ id: a.note.id }).del();
    });
    res.json({ message: 'یادداشت حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// گیرنده یادداشت را از دریافتی‌های خودش پاک می‌کند (اصل یادداشت می‌ماند)
const leaveReceived = async (req, res) => {
  try {
    await db('note_shares').where({ note_id: req.params.id, user_id: req.user.id }).del();
    res.json({ message: 'از دریافتی‌ها حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ---------- فایل‌ها
const addFiles = async (req, res) => {
  try {
    const a = await access(req.params.id, req.user.id);
    if (!a || !a.mine) return res.status(404).json({ message: 'یادداشت پیدا نشد.' });
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ message: 'فایلی انتخاب نشده است.' });

    const cnt = await db('note_files').where({ note_id: a.note.id }).count('* as c').first();
    if (cnt.c + files.length > MAX_FILES_PER_NOTE) {
      return res.status(400).json({ message: `هر یادداشت حداکثر ${MAX_FILES_PER_NOTE} فایل می‌تواند داشته باشد.` });
    }

    for (const f of files) {
      if (BLOCKED_EXT.includes(extOf(fixName(f.originalname)))) {
        return res.status(400).json({ message: 'این نوع فایل مجاز نیست.' });
      }
    }

    const existing = await db('note_files').select('display_name').where({ note_id: a.note.id });
    const used = new Set(existing.map(e => e.display_name));

    const added = await db.transaction(async (trx) => {
      const inserted = [];
      for (const f of files) {
        // اسم پیش‌فرض فایل = موضوع یادداشت (اگر تکراری بود، با شماره)
        let name = a.note.title, n = 1;
        while (used.has(name)) { n += 1; name = `${a.note.title} (${n})`; }
        used.add(name);
        const original = fixName(f.originalname);
        const [r] = await trx('note_files')
          .insert({
            note_id: a.note.id,
            display_name: name.slice(0, 200),
            original_name: original.slice(0, 255),
            mime_type: f.mimetype || null,
            size: f.size,
            file_data: f.buffer,
          })
          .returning('id');
        inserted.push({
          id: r.id,
          display_name: name,
          original_name: original,
          size: f.size,
          mime_type: f.mimetype,
          download_name: downloadName(name, original),
        });
      }
      await trx('notes').where({ id: a.note.id }).update({ updated_at: trx.fn.now() });
      return inserted;
    });

    res.status(201).json({ files: added });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const getFileWithAccess = async (fileId, userId, needOwner) => {
  const f = await db('note_files').where({ id: fileId }).first();
  if (!f) return null;
  const a = await access(f.note_id, userId);
  if (!a || (needOwner && !a.mine)) return null;
  return f;
};

const renameFile = async (req, res) => {
  try {
    const f = await getFileWithAccess(req.params.fileId, req.user.id, true);
    if (!f) return res.status(404).json({ message: 'فایل پیدا نشد.' });
    const name = (req.body.display_name || '').trim();
    if (!name) return res.status(400).json({ message: 'اسم فایل را بنویسید.' });
    await db('note_files').where({ id: f.id }).update({ display_name: name.slice(0, 200) });
    res.json({ message: 'اسم فایل عوض شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const removeFile = async (req, res) => {
  try {
    const f = await getFileWithAccess(req.params.fileId, req.user.id, true);
    if (!f) return res.status(404).json({ message: 'فایل پیدا نشد.' });
    await db.transaction(async (trx) => {
      await trx('note_files').where({ id: f.id }).del();
      await trx('notes').where({ id: f.note_id }).update({ updated_at: trx.fn.now() });
    });
    res.json({ message: 'فایل حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const downloadFile = async (req, res) => {
  try {
    const f = await getFileWithAccess(req.params.fileId, req.user.id, false);
    if (!f) return res.status(404).json({ message: 'فایل پیدا نشد.' });
    const name = downloadName(f.display_name, f.original_name);
    res.setHeader('Content-Type', f.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(f.file_data);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

module.exports = {
  uploadFiles, listMine, listReceived, unreadCount, getRecipients, getOne, create, update, remove,
  leaveReceived, addFiles, renameFile, removeFile, downloadFile,
};
