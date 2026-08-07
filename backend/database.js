const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

const DB_PATH = path.join(__dirname, 'eshop.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

const db = new Database(DB_PATH);

db.pragma('foreign_keys = ON');
db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));

function seed() {
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const productCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;

  if (userCount === 0) {
    const insertUser = db.prepare(
      'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)'
    );
    const users = [
      ['Shop Admin', 'admin@eshop.com', 'admin123', 'admin'],
      ['John Doe', 'john@example.com', 'password123', 'customer'],
      ['Jane Smith', 'jane@example.com', 'password123', 'customer'],
    ];
    for (const [name, email, password, role] of users) {
      insertUser.run(name, email, bcrypt.hashSync(password, 10), role);
    }
    console.log('Seeded 3 users (admin@eshop.com, john@example.com, jane@example.com).');
  }

  if (productCount === 0) {
    const insertProduct = db.prepare(
      'INSERT INTO products (name, description, price, quantity, photo) VALUES (?, ?, ?, ?, ?)'
    );
    const products = [
      [
        'Wireless Laser Printer',
        'Fast, quiet wireless laser printer with automatic duplex printing and mobile app support.',
        129.99,
        15,
        '/images/products/printer.jpg',
      ],
      [
        'Smartphone X Pro',
        'Flagship smartphone with a 6.7-inch AMOLED display, 5G connectivity and triple camera system.',
        699.0,
        25,
        '/images/products/smartphone.jpg',
      ],
      [
        'Noise-Canceling Headphones',
        'Over-ear wireless headphones with active noise cancellation and 30-hour battery life.',
        199.99,
        10,
        '/images/products/headphones.jpg',
      ],
      [
        'Ultra-Wide Gaming Monitor',
        '34-inch curved ultra-wide QHD gaming monitor with 144Hz refresh rate and HDR400.',
        449.5,
        8,
        '/images/products/monitor.jpg',
      ],
      [
        'Mechanical Keyboard',
        'RGB backlit mechanical gaming keyboard with hot-swappable switches and aluminum frame.',
        89.99,
        30,
        '/images/products/keyboard.jpg',
      ],
    ];
    for (const product of products) {
      insertProduct.run(...product);
    }
    console.log('Seeded 5 electronic products.');
  }
}

seed();

module.exports = db;
