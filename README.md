# ⚡ VoltShop — Electronic Products E-Shop

A full-stack web application for an electronic products store with an online
reservation ("Reserve & Pickup") workflow. Built as a monorepo with a Node.js /
Express / SQLite backend and a ReactJS frontend.

## Project Structure

```text
myshop2/
├── backend/
│   ├── database.js      # SQLite connection, schema loader & seed data
│   ├── server.js        # Express REST API
│   ├── schema.sql       # SQL schema (tables + sample data)
│   ├── public/
│   │   └── images/      # Product photos served statically
│   │       └── products/  # printer.jpg, smartphone.jpg, headphones.jpg,
│   │                       # monitor.jpg, keyboard.jpg
│   ├── package.json
│   └── eshop.db         # SQLite database (auto-generated on first start)
├── frontend/
│   ├── public/
│   │   └── index.html
│   ├── src/
│   │   ├── App.js
│   │   ├── index.js
│   │   └── App.css
│   └── package.json
└── README.md
```

## Requirements

- Node.js 18+ (tested on Node 24)
- npm

## Getting Started

### 1. Start the backend (port 5000)

```bash
cd backend
npm install
npm start
```

On first run it creates `eshop.db`, applies `schema.sql`, and seeds sample
users and products automatically.

### 2. Start the frontend (port 3000)

```bash
cd frontend
npm install
npm start
```

Open http://localhost:3000 in your browser.

## Deploying to Render

The repo includes a [`render.yaml`](render.yaml) blueprint that deploys both
services automatically:

| Service           | Type        | URL (free tier)                    |
| ----------------- | ----------- | ---------------------------------- |
| `eshop-backend`   | Web Service | `https://eshop-backend.onrender.com` |
| `eshop-frontend`  | Static Site | `https://eshop-frontend.onrender.com` |

### Steps

1. Push this repository to GitHub (done).
2. Sign in at https://render.com and click **New + → Blueprint**.
3. Select the GitHub repo (`losiutong-kelvin/myshop`) and **Apply**.
4. Render reads `render.yaml`, creates both services, and deploys them.

The frontend build is configured with `REACT_APP_API_URL` pointing at the
backend service, so the SPA talks to the hosted API. If Render assigns your
backend a different `onrender.com` subdomain, update that environment variable
and redeploy the frontend.

> **Note:** Render's free Web Service uses an **ephemeral disk** — the SQLite
> database (`eshop.db`) is recreated from seed data on every deploy/restart.
> Any orders/users created on the live site will not persist. That's fine for a
> demo; for production, swap SQLite for a managed PostgreSQL database.

## Default Accounts

| Role     | Email             | Password     |
| -------- | ----------------- | ------------ |
| Admin    | `admin@eshop.com` | `admin123`   |
| Customer | `john@example.com`| `password123`|
| Customer | `jane@example.com`| `password123`|

## Features

- **Store view** — responsive grid of electronics with images, descriptions,
  pricing, live stock levels, and an "Add to Cart" button.
- **Cart view** — review items, adjust quantities, remove items, and place a
  "Reserve & Pickup" order (stock is validated and deducted at order time).
- **Auth view** — toggleable login/signup with hashed passwords.
- **Admin dashboard** (admin accounts only):
  - Add / edit / delete products.
  - View customer orders and mark them "Paid & Issue Invoice".
  - View all registered user accounts.

## API Endpoints

Base URL: `http://localhost:5000/api`

| Method   | Endpoint                     | Description                                  |
| -------- | ---------------------------- | -------------------------------------------- |
| POST     | `/api/auth/signup`           | Register a new customer account              |
| POST     | `/api/auth/login`            | Log in and receive a token                   |
| GET      | `/api/products`              | List all electronic products                 |
| GET      | `/api/cart/:userId`          | Get a user's cart with product details       |
| POST     | `/api/cart`                  | Add a product / increment its quantity       |
| DELETE   | `/api/cart/:cartId`          | Remove an item from the cart                 |
| POST     | `/api/orders`                | Validate stock, reserve items, create order  |
| POST     | `/api/orders/:id/pay`        | Mark order Completed + issue an invoice      |
| GET      | `/api/admin/products`        | Admin: list products                         |
| POST     | `/api/admin/products`        | Admin: add a product                         |
| PUT      | `/api/admin/products/:id`    | Admin: update a product                      |
| DELETE   | `/api/admin/products/:id`    | Admin: delete a product                      |
| GET      | `/api/admin/orders`          | Admin: view all orders & statuses            |
| GET      | `/api/admin/users`           | Admin: view registered users                 |

Protected routes require an `Authorization: Bearer <token>` header
(`/api/cart*`, `/api/orders*` and all `/api/admin/*`).

## Product Photos

The 5 seeded products ship with real photos stored locally in
`backend/public/images/products/`. The backend serves them statically
(`app.use(express.static('public'))`), so they are available at:

- `http://localhost:5000/images/products/printer.jpg`
- `http://localhost:5000/images/products/smartphone.jpg`
- `http://localhost:5000/images/products/headphones.jpg`
- `http://localhost:5000/images/products/monitor.jpg`
- `http://localhost:5000/images/products/keyboard.jpg`

The `photo` column stores relative paths (e.g. `/images/products/printer.jpg`)
and the frontend resolves them against the backend origin
(`http://localhost:5000`), so no external network calls are needed at runtime.

Photo sources: free, CC-licensed images (Samsung wireless laser printer,
OnePlus smartphone, Sony WH-1000XM5 headphones, office monitors, Razer
mechanical keyboard) found via the [Openverse](https://openverse.org) API.
Feel free to replace any file in `backend/public/images/products/` with your
own images — just keep the same filename.

## Database Schema

- `users` — id, name, email (unique), password, role (`customer`/`admin`), created_at
- `products` — id, name, description, price, quantity, photo
- `carts` — id, user_id, product_id, quantity, `UNIQUE(user_id, product_id)`
- `orders` — id, user_id, total_amount, status (`Reserved`/`Completed`/`Cancelled`), created_at
- `order_items` — id, order_id, product_id, quantity, price
- `invoices` — id, order_id, issued_at, amount_paid

Foreign keys are enforced via `PRAGMA foreign_keys = ON`.
