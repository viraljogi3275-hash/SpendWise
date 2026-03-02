import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const dbPath = process.env.DATABASE_PATH || "transactions.db";
// Ensure directory exists if it's in a subfolder
const dbDir = path.dirname(dbPath);
if (dbDir !== "." && !fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

// Initialize database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    parent_user_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(parent_user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id),
    UNIQUE(user_id, name, type)
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    amount REAL NOT NULL,
    category TEXT NOT NULL,
    description TEXT,
    date TEXT NOT NULL,
    currency TEXT DEFAULT 'USD',
    is_recurring INTEGER DEFAULT 0,
    frequency TEXT,
    receipt_image TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

// Migration: Add parent_user_id if it doesn't exist
try {
  const columns = db.prepare("PRAGMA table_info(users)").all() as any[];
  const hasColumn = columns.some(c => c.name === 'parent_user_id');
  if (!hasColumn) {
    db.prepare("ALTER TABLE users ADD COLUMN parent_user_id INTEGER").run();
    console.log("Migration: Added parent_user_id column to users table.");
  }

  // Migration: Add receipt_image to transactions if it doesn't exist
  const transColumns = db.prepare("PRAGMA table_info(transactions)").all() as any[];
  const hasReceiptColumn = transColumns.some(c => c.name === 'receipt_image');
  if (!hasReceiptColumn) {
    db.prepare("ALTER TABLE transactions ADD COLUMN receipt_image TEXT").run();
    console.log("Migration: Added receipt_image column to transactions table.");
  }
} catch (e) {
  console.error("Migration Error:", e);
}

// Helper to get or create user
const getOrCreateUser = (email: string) => {
  let user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user) {
    const info = db.prepare("INSERT INTO users (email) VALUES (?)").run(email);
    user = { id: info.lastInsertRowid, email, parent_user_id: null };
    
    // Seed default categories for new user
    const income = ['Salary', 'Freelance', 'Gift', 'Investment', 'Other'];
    const expense = ['Food', 'Transport', 'Rent', 'Shopping', 'Entertainment', 'Health', 'Utilities', 'Other'];
    const insert = db.prepare("INSERT INTO categories (user_id, name, type) VALUES (?, ?, ?)");
    income.forEach(c => insert.run(user.id, c, 'income'));
    expense.forEach(c => insert.run(user.id, c, 'expense'));
  }
  
  // If this user is a guest, return the parent user's ID for data access
  const effectiveId = user.parent_user_id || user.id;
  return { ...user, effectiveId };
};

async function startServer() {
  const app = express();
  const PORT = process.env.PORT || 3000;

  // Vite middleware for development
  const isProd = process.env.NODE_ENV === "production";
  const distPath = path.join(process.cwd(), "dist");
  const useVite = !isProd || !fs.existsSync(distPath);

  console.log(`Server Mode: ${useVite ? 'Development (Vite)' : 'Production (Static)'}`);
  console.log(`NODE_ENV: ${process.env.NODE_ENV}`);
  console.log(`Dist Path Exists: ${fs.existsSync(distPath)}`);

  app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.url}`);
    next();
  });

  app.use(express.json({ limit: '10mb' }));

  app.get("/ping", (req, res) => res.send("pong"));

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({ 
      status: "ok", 
      mode: useVite ? "dev" : "prod",
      env: process.env.NODE_ENV,
      distExists: fs.existsSync(distPath)
    });
  });

  app.get("/api/debug", (req, res) => {
    res.json({
      headers: req.headers,
      url: req.url,
      method: req.method,
      cwd: process.cwd(),
      files: fs.readdirSync(process.cwd())
    });
  });

  // Middleware to get user from email header
  app.use((req, res, next) => {
    const email = req.headers['x-user-email'] as string;
    if (email) {
      (req as any).user = getOrCreateUser(email.trim().toLowerCase());
    }
    next();
  });

  // Categories API
  app.get("/api/categories", (req, res) => {
    const user = (req as any).user;
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    const categories = db.prepare("SELECT * FROM categories WHERE user_id = ?").all(user.effectiveId);
    res.json(categories);
  });

  app.post("/api/categories", (req, res) => {
    const user = (req as any).user;
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    const { name, type } = req.body;
    try {
      db.prepare("INSERT INTO categories (user_id, name, type) VALUES (?, ?, ?)").run(user.effectiveId, name, type);
      res.status(201).json({ name, type });
    } catch (error) {
      res.status(400).json({ error: "Category already exists" });
    }
  });

  // Transactions API
  app.get("/api/transactions", (req, res) => {
    const user = (req as any).user;
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    
    const { search, category, type, startDate, endDate } = req.query;
    let query = "SELECT * FROM transactions WHERE user_id = ?";
    const params = [user.effectiveId];

    if (search) {
      query += " AND (description LIKE ? OR category LIKE ?)";
      params.push(`%${search}%`, `%${search}%`);
    }
    if (category) {
      query += " AND category = ?";
      params.push(category);
    }
    if (type) {
      query += " AND type = ?";
      params.push(type);
    }
    if (startDate) {
      query += " AND date >= ?";
      params.push(startDate);
    }
    if (endDate) {
      query += " AND date <= ?";
      params.push(endDate);
    }

    query += " ORDER BY date DESC, created_at DESC";
    
    try {
      const transactions = db.prepare(query).all(...params);
      res.json(transactions);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch transactions" });
    }
  });

  app.post("/api/transactions", (req, res) => {
    const user = (req as any).user;
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const { type, amount, category, description, date, currency, is_recurring, frequency, receipt_image } = req.body;
    try {
      const info = db.prepare(
        "INSERT INTO transactions (user_id, type, amount, category, description, date, currency, is_recurring, frequency, receipt_image) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(user.effectiveId, type, amount, category, description, date, currency || 'USD', is_recurring ? 1 : 0, frequency || null, receipt_image || null);
      
      const newTransaction = db.prepare("SELECT * FROM transactions WHERE id = ?").get(info.lastInsertRowid);
      res.status(201).json(newTransaction);
    } catch (error) {
      res.status(500).json({ error: "Failed to create transaction" });
    }
  });

  app.put("/api/transactions/:id", (req, res) => {
    const user = (req as any).user;
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const { id } = req.params;
    const { type, amount, category, description, date, currency, is_recurring, frequency, receipt_image } = req.body;
    
    try {
      // Ensure transaction belongs to user
      const existing = db.prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ?").get(id, user.effectiveId);
      if (!existing) return res.status(404).json({ error: "Transaction not found" });

      db.prepare(
        "UPDATE transactions SET type = ?, amount = ?, category = ?, description = ?, date = ?, currency = ?, is_recurring = ?, frequency = ?, receipt_image = ? WHERE id = ?"
      ).run(type, amount, category, description, date, currency || 'USD', is_recurring ? 1 : 0, frequency || null, receipt_image || null, id);
      
      const updated = db.prepare("SELECT * FROM transactions WHERE id = ?").get(id);
      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: "Failed to update transaction" });
    }
  });

  app.delete("/api/transactions/:id", (req, res) => {
    const user = (req as any).user;
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const { id } = req.params;
    try {
      const result = db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?").run(id, user.effectiveId);
      if (result.changes === 0) return res.status(404).json({ error: "Transaction not found" });
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete transaction" });
    }
  });

  // Share API
  app.post("/api/share", (req, res) => {
    const user = (req as any).user;
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    
    const { email } = req.body;
    if (!email || !email.includes('@')) return res.status(400).json({ error: "Invalid email" });
    if (email.toLowerCase() === user.email.toLowerCase()) return res.status(400).json({ error: "Cannot share with yourself" });

    try {
      // Check if user already exists
      let targetUser = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      if (targetUser) {
        // Update existing user to point to current workspace
        db.prepare("UPDATE users SET parent_user_id = ? WHERE id = ?").run(user.effectiveId, targetUser.id);
      } else {
        // Create new user as guest
        db.prepare("INSERT INTO users (email, parent_user_id) VALUES (?, ?)").run(email, user.effectiveId);
      }
      res.json({ success: true, message: `Access shared with ${email}` });
    } catch (error: any) {
      console.error("Share Error:", error);
      res.status(500).json({ error: error.message || "Failed to share access" });
    }
  });

  // Receipt Scanning API
  app.post("/api/scan-receipt", async (req, res) => {
    const { image } = req.body; // base64
    if (!image) return res.status(400).json({ error: "No image provided" });

    try {
      const { GoogleGenAI } = await import("@google/genai");
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview",
        contents: [
          {
            parts: [
              { text: "Extract the total amount, date (YYYY-MM-DD), and a likely category (Food, Transport, Shopping, Utilities, Health, Entertainment, or Other) from this receipt. Return ONLY JSON." },
              { inlineData: { mimeType: "image/jpeg", data: image.split(',')[1] } }
            ]
          }
        ],
        config: { responseMimeType: "application/json" }
      });

      res.json(JSON.parse(response.text || "{}"));
    } catch (error) {
      console.error("Gemini Error:", error);
      res.status(500).json({ error: "Failed to scan receipt" });
    }
  });

  app.delete("/api/transactions/:id", (req, res) => {
    try {
      db.prepare("DELETE FROM transactions WHERE id = ?").run(req.params.id);
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ error: "Failed to delete transaction" });
    }
  });

  if (useVite) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    
    app.use(vite.middlewares);

    app.all("*", async (req, res, next) => {
      if (req.path.startsWith("/api/")) return next();
      
      try {
        const templatePath = path.resolve(process.cwd(), "index.html");
        let template = fs.readFileSync(templatePath, "utf-8");
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ "Content-Type": "text/html" }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) return res.status(404).json({ error: "API not found" });
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(Number(PORT), "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
