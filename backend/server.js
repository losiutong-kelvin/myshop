const crypto = require('crypto');
const path = require('path');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const sessions = new Map();

function createToken(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, userId);
  return token;
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.created_at,
  };
}

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : header;
  const userId = sessions.get(token);
  if (!userId) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const user = db
    .prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?')
    .get(userId);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  req.user = user;
  req.token = token;
  next();
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

function validateEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/* ------------------------------ AUTH ------------------------------ */

app.post('/api/auth/signup', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Name is required' });
  }
  if (!validateEmail(email)) {
    return res.status(400).json({ error: 'A valid email is required' });
  }
  if (!password || String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }
  const hashed = bcrypt.hashSync(String(password), 10);
  const result = db
    .prepare('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)')
    .run(name.trim(), email.toLowerCase(), hashed, 'customer');
  const user = db
    .prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?')
    .get(result.lastInsertRowid);
  const token = createToken(user.id);
  res.status(201).json({ token, user: publicUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!validateEmail(email) || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  const user = db
    .prepare('SELECT id, name, email, password, role, created_at FROM users WHERE email = ?')
    .get(email.toLowerCase());
  if (!user || !bcrypt.compareSync(String(password), user.password)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const token = createToken(user.id);
  res.json({ token, user: publicUser(user) });
});

/* ---------------------------- PRODUCTS ----------------------------- */

app.get('/api/products', (req, res) => {
  const products = db.prepare('SELECT * FROM products ORDER BY id').all();
  res.json(products);
});

/* ------------------------------ CART ------------------------------ */

app.get('/api/cart/:userId', auth, (req, res) => {
  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId !== req.user.id) {
    return res.status(403).json({ error: 'You can only access your own cart' });
  }
  const items = db
    .prepare(
      `SELECT c.id, c.user_id AS userId, c.product_id AS productId, c.quantity,
              p.name, p.description, p.price, p.photo, p.quantity AS stock
       FROM carts c
       JOIN products p ON p.id = c.product_id
       WHERE c.user_id = ?
       ORDER BY c.id`
    )
    .all(userId);
  res.json(items);
});

app.post('/api/cart', auth, (req, res) => {
  const userId = req.user.id;
  const productId = Number(req.body && req.body.productId);
  const addQty = Number(req.body && req.body.quantity) || 1;
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ error: 'A valid productId is required' });
  }
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const existing = db
    .prepare('SELECT * FROM carts WHERE user_id = ? AND product_id = ?')
    .get(userId, productId);
  const currentQty = existing ? existing.quantity : 0;
  const newQty = currentQty + addQty;
  if (newQty > product.quantity) {
    return res.status(400).json({
      error: `Only ${product.quantity} units of "${product.name}" are in stock`,
    });
  }
  if (existing) {
    db.prepare('UPDATE carts SET quantity = ? WHERE id = ?').run(newQty, existing.id);
  } else {
    db.prepare('INSERT INTO carts (user_id, product_id, quantity) VALUES (?, ?, ?)').run(
      userId,
      productId,
      newQty
    );
  }
  res.status(201).json({ message: 'Item added to cart' });
});

app.delete('/api/cart/:cartId', auth, (req, res) => {
  const cartId = Number(req.params.cartId);
  if (!Number.isInteger(cartId)) {
    return res.status(400).json({ error: 'Invalid cart item id' });
  }
  const item = db.prepare('SELECT * FROM carts WHERE id = ?').get(cartId);
  if (!item || item.user_id !== req.user.id) {
    return res.status(404).json({ error: 'Cart item not found' });
  }
  db.prepare('DELETE FROM carts WHERE id = ?').run(cartId);
  res.json({ message: 'Item removed from cart' });
});

/* --------------------------- ORDERS ------------------------------- */

app.post('/api/orders', auth, (req, res) => {
  const userId = req.user.id;
  const cartItems = db
    .prepare(
      `SELECT c.id AS cartId, c.quantity AS qty, p.id AS productId,
              p.name AS name, p.price AS price, p.quantity AS stock
       FROM carts c
       JOIN products p ON p.id = c.product_id
       WHERE c.user_id = ?`
    )
    .all(userId);

  if (cartItems.length === 0) {
    return res.status(400).json({ error: 'Your cart is empty' });
  }

  for (const item of cartItems) {
    if (item.qty > item.stock) {
      return res.status(400).json({
        error: `Only ${item.stock} units of "${item.name}" are in stock`,
      });
    }
  }

  const placeOrder = db.transaction(() => {
    const total = cartItems.reduce((sum, item) => sum + item.qty * item.price, 0);
    const orderId = db
      .prepare("INSERT INTO orders (user_id, total_amount, status) VALUES (?, ?, 'Reserved')")
      .run(userId, total).lastInsertRowid;

    const insertItem = db.prepare(
      'INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)'
    );
    const deductStock = db.prepare('UPDATE products SET quantity = quantity - ? WHERE id = ?');
    for (const item of cartItems) {
      insertItem.run(orderId, item.productId, item.qty, item.price);
      deductStock.run(item.qty, item.productId);
    }
    db.prepare('DELETE FROM carts WHERE user_id = ?').run(userId);
    return { orderId, total };
  });

  const result = placeOrder();
  res.status(201).json({
    message: 'Order placed (Reserved). Stock has been reserved for pickup.',
    orderId: result.orderId,
    totalAmount: result.total,
    status: 'Reserved',
  });
});

app.post('/api/orders/:id/pay', auth, (req, res) => {
  const orderId = Number(req.params.id);
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }
  if (order.status === 'Completed') {
    return res.status(400).json({ error: 'Order is already completed' });
  }
  if (order.status === 'Cancelled') {
    return res.status(400).json({ error: 'Cancelled orders cannot be paid' });
  }
  db.prepare("UPDATE orders SET status = 'Completed' WHERE id = ?").run(orderId);
  db.prepare('INSERT INTO invoices (order_id, amount_paid) VALUES (?, ?)').run(
    orderId,
    order.total_amount
  );
  const invoice = db.prepare('SELECT * FROM invoices WHERE order_id = ?').get(orderId);
  res.json({
    message: 'Order marked as completed and invoice issued',
    orderId,
    status: 'Completed',
    invoice,
  });
});

app.post('/api/orders/:id/cancel', auth, (req, res) => {
  const orderId = Number(req.params.id);
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }
  if (order.status !== 'Reserved') {
    return res.status(400).json({ error: 'Only reserved orders can be cancelled' });
  }
  const cancel = db.transaction(() => {
    db.prepare("UPDATE orders SET status = 'Cancelled' WHERE id = ?").run(orderId);
    const items = db
      .prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?')
      .all(orderId);
    const restock = db.prepare('UPDATE products SET quantity = quantity + ? WHERE id = ?');
    for (const item of items) {
      restock.run(item.quantity, item.product_id);
    }
  });
  cancel();
  res.json({ message: 'Order cancelled and stock restored', orderId, status: 'Cancelled' });
});

/* ------------------------------ ADMIN ------------------------------ */

app.get('/api/admin/products', auth, adminOnly, (req, res) => {
  res.json(db.prepare('SELECT * FROM products ORDER BY id').all());
});

app.post('/api/admin/products', auth, adminOnly, (req, res) => {
  const { name, description, price, quantity, photo } = req.body || {};
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'Product name is required' });
  }
  if (!Number.isFinite(Number(price)) || Number(price) < 0) {
    return res.status(400).json({ error: 'A valid price is required' });
  }
  if (!Number.isInteger(Number(quantity)) || Number(quantity) < 0) {
    return res.status(400).json({ error: 'A valid quantity is required' });
  }
  const result = db
    .prepare('INSERT INTO products (name, description, price, quantity, photo) VALUES (?, ?, ?, ?, ?)')
    .run(
      name.trim(),
      (description || '').trim(),
      Number(price),
      Number(quantity),
      (photo || '').trim()
    );
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(product);
});

app.put('/api/admin/products/:id', auth, adminOnly, (req, res) => {
  const productId = Number(req.params.id);
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const { name, description, price, quantity, photo } = req.body || {};
  const newName = name && String(name).trim() ? String(name).trim() : product.name;
  const newPrice = Number.isFinite(Number(price)) ? Number(price) : product.price;
  const newQuantity = Number.isInteger(Number(quantity)) ? Number(quantity) : product.quantity;
  const newPhoto = photo !== undefined && photo !== null ? String(photo).trim() : product.photo;
  const newDescription =
    description !== undefined && description !== null ? String(description).trim() : product.description;
  db.prepare(
    'UPDATE products SET name = ?, description = ?, price = ?, quantity = ?, photo = ? WHERE id = ?'
  ).run(newName, newDescription, newPrice, newQuantity, newPhoto, productId);
  res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(productId));
});

app.delete('/api/admin/products/:id', auth, adminOnly, (req, res) => {
  const productId = Number(req.params.id);
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }
  db.prepare('DELETE FROM products WHERE id = ?').run(productId);
  res.json({ message: 'Product deleted' });
});

app.get('/api/admin/orders', auth, adminOnly, (req, res) => {
  const orders = db
    .prepare(
      `SELECT o.id, o.user_id AS userId, u.name AS customerName, u.email AS customerEmail,
              o.total_amount AS totalAmount, o.status, o.created_at AS createdAt
       FROM orders o
       JOIN users u ON u.id = o.user_id
       ORDER BY o.id DESC`
    )
    .all();
  const getItems = db.prepare(
    `SELECT oi.product_id AS productId, p.name AS productName, oi.quantity, oi.price
     FROM order_items oi
     JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = ?`
  );
  for (const order of orders) {
    order.items = getItems.all(order.id);
    const invoice = db
      .prepare('SELECT id, issued_at AS issuedAt, amount_paid AS amountPaid FROM invoices WHERE order_id = ?')
      .get(order.id);
    order.invoice = invoice || null;
  }
  res.json(orders);
});

app.get('/api/admin/users', auth, adminOnly, (req, res) => {
  const users = db
    .prepare('SELECT id, name, email, role, created_at AS createdAt FROM users ORDER BY id')
    .all();
  res.json(users);
});

/* ------------------------------ SERVER ------------------------------ */

app.listen(PORT, () => {
  console.log(`E-shop backend running on http://localhost:${PORT}`);
});
