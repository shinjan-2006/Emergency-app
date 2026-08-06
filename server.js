// server.js
const path = require('path');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { loadDB, saveDB } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use(
  session({
    secret: process.env.SESSION_SECRET || 'change-this-secret-in-production',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24 * 7, // 1 week
    },
  })
);

// ---------- helpers ----------
function requireLogin(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Not logged in' });
  }
  next();
}

function publicUserView(user) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    emergencyToken: user.emergencyToken,
    contacts: user.contacts || [],
    medical: user.medical || {},
  };
}

// ---------- auth routes ----------
app.post('/api/signup', (req, res) => {
  const { username, password, name } = req.body || {};
  if (!username || !password || !name) {
    return res.status(400).json({ error: 'Name, username and password are required.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const db = loadDB();
  const exists = db.users.find(
    (u) => u.username.toLowerCase() === username.toLowerCase()
  );
  if (exists) {
    return res.status(409).json({ error: 'That username is already taken.' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const newUser = {
    id: uuidv4(),
    username,
    passwordHash,
    name,
    emergencyToken: uuidv4(), // used for the public, no-login emergency page
    contacts: [],
    medical: {
      bloodType: '',
      allergies: '',
      conditions: '',
      medications: '',
      notes: '',
    },
    createdAt: new Date().toISOString(),
  };

  db.users.push(newUser);
  saveDB(db);

  req.session.userId = newUser.id;
  res.json({ user: publicUserView(newUser) });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const db = loadDB();
  const user = db.users.find(
    (u) => u.username.toLowerCase() === username.toLowerCase()
  );
  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  req.session.userId = user.id;
  res.json({ user: publicUserView(user) });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/me', requireLogin, (req, res) => {
  const db = loadDB();
  const user = db.users.find((u) => u.id === req.session.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  res.json({ user: publicUserView(user) });
});

// ---------- profile (protected) ----------
app.put('/api/profile', requireLogin, (req, res) => {
  const { name, contacts, medical } = req.body || {};
  const db = loadDB();
  const user = db.users.find((u) => u.id === req.session.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  if (typeof name === 'string' && name.trim()) user.name = name.trim();

  if (Array.isArray(contacts)) {
    user.contacts = contacts
      .filter((c) => c && (c.name || c.phone))
      .map((c) => ({
        name: (c.name || '').trim(),
        relation: (c.relation || '').trim(),
        phone: (c.phone || '').trim(),
      }));
  }

  if (medical && typeof medical === 'object') {
    user.medical = {
      bloodType: (medical.bloodType || '').trim(),
      allergies: (medical.allergies || '').trim(),
      conditions: (medical.conditions || '').trim(),
      medications: (medical.medications || '').trim(),
      notes: (medical.notes || '').trim(),
    };
  }

  saveDB(db);
  res.json({ user: publicUserView(user) });
});

// Regenerate the public emergency link (invalidates the old one)
app.post('/api/profile/regenerate-link', requireLogin, (req, res) => {
  const db = loadDB();
  const user = db.users.find((u) => u.id === req.session.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  user.emergencyToken = uuidv4();
  saveDB(db);
  res.json({ user: publicUserView(user) });
});

// ---------- public emergency view (NO login required) ----------
// This is the link you'd put on a phone lock screen, wallet card,
// medical bracelet QR code, etc. It only exposes what's needed
// in an emergency — never the username/password.
app.get('/api/emergency/:token', (req, res) => {
  const db = loadDB();
  const user = db.users.find((u) => u.emergencyToken === req.params.token);
  if (!user) return res.status(404).json({ error: 'No record found for this link.' });

  res.json({
    name: user.name,
    contacts: user.contacts || [],
    medical: user.medical || {},
  });
});

app.listen(PORT, () => {
  console.log(`Emergency info app running at http://localhost:${PORT}`);
});
