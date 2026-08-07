import React, { useCallback, useEffect, useState } from 'react';

const API_ORIGIN = process.env.REACT_APP_API_URL || 'http://localhost:5000';
const API = `${API_ORIGIN}/api`;

function photoUrl(photo) {
  if (!photo) return null;
  return photo.startsWith('http') ? photo : API_ORIGIN + photo;
}

async function api(path, { method = 'GET', body, auth = true } = {}) {
  const token = localStorage.getItem('eshop_token');
  const headers = { 'Content-Type': 'application/json' };
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(API + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const currency = (n) => `$${Number(n).toFixed(2)}`;

function readStoredUser() {
  try {
    const raw = localStorage.getItem('eshop_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [user, setUser] = useState(readStoredUser);
  const [view, setView] = useState('store');
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);
  const [toast, setToast] = useState(null);
  const [orderPlaced, setOrderPlaced] = useState(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshProducts = useCallback(async () => {
    try {
      const data = await api('/products', { auth: false });
      setProducts(data);
    } catch (err) {
      setToast(err.message);
    }
  }, []);

  const refreshCart = useCallback(async () => {
    if (!user) {
      setCart([]);
      return;
    }
    try {
      setCart(await api(`/cart/${user.id}`));
    } catch (err) {
      setToast(err.message);
    }
  }, [user]);

  useEffect(() => {
    refreshProducts();
  }, [refreshProducts]);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  useEffect(() => {
    if (view === 'admin' && (!user || user.role !== 'admin')) {
      setView('store');
    }
  }, [view, user]);

  function setAuth(token, loggedInUser) {
    localStorage.setItem('eshop_token', token);
    localStorage.setItem('eshop_user', JSON.stringify(loggedInUser));
    setUser(loggedInUser);
    setView('store');
    setToast(`Welcome, ${loggedInUser.name}!`);
  }

  function logout() {
    localStorage.removeItem('eshop_token');
    localStorage.removeItem('eshop_user');
    setUser(null);
    setCart([]);
    setOrderPlaced(null);
    setView('store');
    setToast('You have been signed out.');
  }

  async function addToCart(product) {
    if (!user) {
      setToast('Please sign in to add items to your cart.');
      setView('auth');
      return;
    }
    try {
      await api('/cart', { method: 'POST', body: { productId: product.id, quantity: 1 } });
      await refreshCart();
      setToast(`Added "${product.name}" to your cart.`);
    } catch (err) {
      setToast(err.message);
    }
  }

  async function updateCartQuantity(item, delta) {
    try {
      await api('/cart', {
        method: 'POST',
        body: { productId: item.productId, quantity: delta },
      });
      await refreshCart();
    } catch (err) {
      setToast(err.message);
    }
  }

  async function removeCartItem(item) {
    try {
      await api(`/cart/${item.id}`, { method: 'DELETE' });
      await refreshCart();
      setToast(`Removed "${item.name}" from your cart.`);
    } catch (err) {
      setToast(err.message);
    }
  }

  async function placeOrder() {
    try {
      const result = await api('/orders', { method: 'POST', body: {} });
      setOrderPlaced(result);
      setToast('Order placed! Stock has been reserved for pickup.');
      await refreshProducts();
      await refreshCart();
    } catch (err) {
      setToast(err.message);
    }
  }

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="app">
      <header className="navbar">
        <div className="navbar-inner">
          <div className="brand" onClick={() => setView('store')}>
            <span className="brand-logo">⚡</span> VoltShop
          </div>
          <nav className="nav-links">
            <button
              className={`nav-link ${view === 'store' ? 'active' : ''}`}
              onClick={() => setView('store')}
            >
              Store
            </button>
            <button
              className={`nav-link ${view === 'cart' ? 'active' : ''}`}
              onClick={() => setView('cart')}
            >
              Cart {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
            </button>
            {user && user.role === 'admin' && (
              <button
                className={`nav-link ${view === 'admin' ? 'active' : ''}`}
                onClick={() => setView('admin')}
              >
                Admin
              </button>
            )}
          </nav>
          <div className="nav-auth">
            {user ? (
              <>
                <span className="nav-user">
                  {user.name}
                  {user.role === 'admin' && <em className="role-tag">admin</em>}
                </span>
                <button className="btn btn-ghost" onClick={logout}>
                  Log out
                </button>
              </>
            ) : (
              <button className="btn btn-primary" onClick={() => setView('auth')}>
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="main">
        {view === 'store' && (
          <StoreView products={products} onAddToCart={addToCart} loggedIn={!!user} />
        )}
        {view === 'cart' && (
          <CartView
            cart={cart}
            onRemove={removeCartItem}
            onUpdateQty={updateCartQuantity}
            onCheckout={placeOrder}
            orderPlaced={orderPlaced}
            onBrowse={() => setView('store')}
          />
        )}
        {view === 'auth' && <AuthView onAuthSuccess={setAuth} />}
        {view === 'admin' && user && user.role === 'admin' && <AdminView />}
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

/* ------------------------------ Store ------------------------------ */

function StoreView({ products, onAddToCart, loggedIn }) {
  return (
    <section>
      <div className="page-heading">
        <h1>Electronic Products</h1>
        <p>Reserve online, pay at the counter, and pick up in store.</p>
      </div>
      {products.length === 0 ? (
        <p className="empty-state">No products available yet.</p>
      ) : (
        <div className="product-grid">
          {products.map((product) => {
            const lowStock = product.quantity <= 5;
            const outOfStock = product.quantity <= 0;
            return (
              <div className="product-card" key={product.id}>
                <div className="product-image">
                  {product.photo ? (
                    <img src={photoUrl(product.photo)} alt={product.name} loading="lazy" />
                  ) : (
                    <div className="image-placeholder">{product.name[0]}</div>
                  )}
                </div>
                <div className="product-body">
                  <h3>{product.name}</h3>
                  <p className="product-description">{product.description}</p>
                  <div className="product-footer">
                    <span className="product-price">{currency(product.price)}</span>
                    <span className={`stock-tag ${lowStock ? 'low' : ''} ${outOfStock ? 'out' : ''}`}>
                      {outOfStock ? 'Out of stock' : `${product.quantity} in stock`}
                    </span>
                  </div>
                  <button
                    className="btn btn-primary btn-block"
                    onClick={() => onAddToCart(product)}
                    disabled={outOfStock}
                  >
                    {loggedIn ? 'Add to Cart' : 'Sign in to buy'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ------------------------------ Cart ------------------------------ */

function CartView({ cart, onRemove, onUpdateQty, onCheckout, orderPlaced, onBrowse }) {
  const total = cart.reduce((sum, item) => sum + item.quantity * item.price, 0);

  if (orderPlaced) {
    return (
      <section className="panel">
        <div className="success-banner">
          <h2>Order #{orderPlaced.orderId} placed successfully!</h2>
          <p>
            Status: <strong>{orderPlaced.status}</strong>. Your total is{' '}
            <strong>{currency(orderPlaced.totalAmount)}</strong>. Stock has been reserved — please
            pay at the counter to complete pickup.
          </p>
          <button className="btn btn-primary" onClick={onBrowse}>
            Continue shopping
          </button>
        </div>
      </section>
    );
  }

  if (cart.length === 0) {
    return (
      <section className="panel">
        <div className="empty-state">
          <h2>Your cart is empty</h2>
          <p>Browse the store and add some electronics to reserve.</p>
          <button className="btn btn-primary" onClick={onBrowse}>
            Go to Store
          </button>
        </div>
      </section>
    );
  }

  return (
    <section>
      <div className="page-heading">
        <h1>Your Cart</h1>
        <p>Review items before placing your reserve &amp; pickup order.</p>
      </div>
      <div className="cart-layout">
        <div className="cart-items">
          {cart.map((item) => (
            <div className="cart-item" key={item.id}>
              <div className="cart-item-image">
                {item.photo ? (
                  <img src={photoUrl(item.photo)} alt={item.name} loading="lazy" />
                ) : (
                  <div className="image-placeholder">{item.name[0]}</div>
                )}
              </div>
              <div className="cart-item-info">
                <h3>{item.name}</h3>
                <span className="cart-item-price">{currency(item.price)} each</span>
              </div>
              <div className="cart-item-actions">
                <div className="qty-control">
                  <button onClick={() => onUpdateQty(item, -1)} disabled={item.quantity <= 1}>
                    −
                  </button>
                  <span>{item.quantity}</span>
                  <button
                    onClick={() => onUpdateQty(item, 1)}
                    disabled={item.quantity >= item.stock}
                  >
                    +
                  </button>
                </div>
                <span className="cart-line-total">{currency(item.quantity * item.price)}</span>
                <button className="btn btn-danger" onClick={() => onRemove(item)}>
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
        <aside className="cart-summary">
          <h2>Order Summary</h2>
          <div className="summary-row">
            <span>Items</span>
            <span>{cart.reduce((s, i) => s + i.quantity, 0)}</span>
          </div>
          <div className="summary-row">
            <span>Subtotal</span>
            <span>{currency(total)}</span>
          </div>
          <div className="summary-row total">
            <span>Total</span>
            <span>{currency(total)}</span>
          </div>
          <button className="btn btn-success btn-block btn-lg" onClick={onCheckout}>
            Place Order (Reserve &amp; Pickup)
          </button>
          <p className="checkout-note">
            Placing an order reserves stock and holds it for in-store pickup.
          </p>
        </aside>
      </div>
    </section>
  );
}

/* ------------------------------ Auth ------------------------------ */

function AuthView({ onAuthSuccess }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  function update(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    setError(null);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/signup';
      const body =
        mode === 'login'
          ? { email: form.email, password: form.password }
          : { name: form.name, email: form.email, password: form.password };
      const data = await api(endpoint, { method: 'POST', body, auth: false });
      onAuthSuccess(data.token, data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const isLogin = mode === 'login';

  return (
    <section className="auth-wrap">
      <div className="auth-card">
        <h2>{isLogin ? 'Sign In' : 'Create Account'}</h2>
        <p className="auth-sub">
          {isLogin
            ? 'Welcome back! Log in to shop and manage your reservations.'
            : 'Join VoltShop to start reserving electronics for pickup.'}
        </p>
        <form onSubmit={handleSubmit}>
          {!isLogin && (
            <label>
              Name
              <input
                type="text"
                value={form.name}
                onChange={(e) => update('name', e.target.value)}
                placeholder="Your full name"
                required
              />
            </label>
          )}
          <label>
            Email
            <input
              type="email"
              value={form.email}
              onChange={(e) => update('email', e.target.value)}
              placeholder="you@example.com"
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={form.password}
              onChange={(e) => update('password', e.target.value)}
              placeholder={isLogin ? 'Your password' : 'At least 6 characters'}
              minLength={6}
              required
            />
          </label>
          {error && <div className="error-banner">{error}</div>}
          <button className="btn btn-primary btn-block btn-lg" disabled={busy}>
            {busy ? 'Please wait…' : isLogin ? 'Sign In' : 'Sign Up'}
          </button>
        </form>
        <p className="auth-toggle">
          {isLogin ? "Don't have an account?" : 'Already have an account?'}{' '}
          <button onClick={() => setMode(isLogin ? 'signup' : 'login')}>
            {isLogin ? 'Sign up' : 'Sign in'}
          </button>
        </p>
      </div>
    </section>
  );
}

/* ------------------------------ Admin ------------------------------ */

function AdminView() {
  const [tab, setTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [users, setUsers] = useState([]);
  const [toast, setToast] = useState(null);
  const emptyForm = { name: '', description: '', price: '', quantity: '', photo: '' };
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadProducts = useCallback(async () => {
    try {
      setProducts(await api('/admin/products'));
    } catch (err) {
      setToast(err.message);
    }
  }, []);

  const loadOrders = useCallback(async () => {
    try {
      setOrders(await api('/admin/orders'));
    } catch (err) {
      setToast(err.message);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    try {
      setUsers(await api('/admin/users'));
    } catch (err) {
      setToast(err.message);
    }
  }, []);

  useEffect(() => {
    loadProducts();
    loadOrders();
    loadUsers();
  }, [loadProducts, loadOrders, loadUsers]);

  function update(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function submitProduct(event) {
    event.preventDefault();
    const body = {
      name: form.name,
      description: form.description,
      price: Number(form.price),
      quantity: Number(form.quantity),
      photo: form.photo,
    };
    try {
      if (editingId) {
        await api(`/admin/products/${editingId}`, { method: 'PUT', body });
        setToast('Product updated.');
      } else {
        await api('/admin/products', { method: 'POST', body });
        setToast('Product added.');
      }
      setForm(emptyForm);
      setEditingId(null);
      await loadProducts();
    } catch (err) {
      setToast(err.message);
    }
  }

  function editProduct(product) {
    setEditingId(product.id);
    setForm({
      name: product.name,
      description: product.description || '',
      price: product.price,
      quantity: product.quantity,
      photo: product.photo || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function deleteProduct(product) {
    if (!window.confirm(`Delete "${product.name}"?`)) return;
    try {
      await api(`/admin/products/${product.id}`, { method: 'DELETE' });
      if (editingId === product.id) {
        setEditingId(null);
        setForm(emptyForm);
      }
      setToast('Product deleted.');
      await loadProducts();
    } catch (err) {
      setToast(err.message);
    }
  }

  async function markPaid(order) {
    try {
      await api(`/orders/${order.id}/pay`, { method: 'POST' });
      setToast(`Order #${order.id} marked as paid and invoice issued.`);
      await loadOrders();
    } catch (err) {
      setToast(err.message);
    }
  }

  return (
    <section>
      <div className="page-heading">
        <h1>Admin Dashboard</h1>
        <p>Manage products, mark orders as paid, and review customer accounts.</p>
      </div>

      <div className="tabs">
        <button className={`tab ${tab === 'products' ? 'active' : ''}`} onClick={() => setTab('products')}>
          Products
        </button>
        <button className={`tab ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
          Orders
        </button>
        <button className={`tab ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>
          Users
        </button>
      </div>

      {tab === 'products' && (
        <div className="admin-products">
          <div className="panel">
            <h3>{editingId ? `Edit Product #${editingId}` : 'Add New Product'}</h3>
            <form className="form-grid" onSubmit={submitProduct}>
              <label>
                Name
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => update('name', e.target.value)}
                  placeholder="e.g. 4K Webcam"
                  required
                />
              </label>
              <label>
                Price (USD)
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.price}
                  onChange={(e) => update('price', e.target.value)}
                  placeholder="0.00"
                  required
                />
              </label>
              <label>
                Quantity
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={form.quantity}
                  onChange={(e) => update('quantity', e.target.value)}
                  placeholder="0"
                  required
                />
              </label>
              <label className="form-wide">
                Photo URL
                <input
                  type="text"
                  value={form.photo}
                  onChange={(e) => update('photo', e.target.value)}
                  placeholder="https://example.com/image.png"
                />
              </label>
              <label className="form-wide">
                Description
                <textarea
                  value={form.description}
                  onChange={(e) => update('description', e.target.value)}
                  rows="2"
                  placeholder="Short product description"
                />
              </label>
              <div className="form-actions form-wide">
                <button type="submit" className="btn btn-primary">
                  {editingId ? 'Save Changes' : 'Add Product'}
                </button>
                {editingId && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      setEditingId(null);
                      setForm(emptyForm);
                    }}
                  >
                    Cancel edit
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="table-wrap panel">
            <h3>All Products</h3>
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="table-empty">
                      No products yet.
                    </td>
                  </tr>
                ) : (
                  products.map((product) => (
                    <tr key={product.id}>
                      <td>{product.id}</td>
                      <td>{product.name}</td>
                      <td>{currency(product.price)}</td>
                      <td>
                        <span className={`stock-tag ${product.quantity <= 5 ? 'low' : ''}`}>
                          {product.quantity}
                        </span>
                      </td>
                      <td className="row-actions">
                        <button className="btn btn-sm" onClick={() => editProduct(product)}>
                          Edit
                        </button>
                        <button className="btn btn-sm btn-danger" onClick={() => deleteProduct(product)}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="table-wrap panel">
          <h3>Customer Orders</h3>
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
                <th>Invoice</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="table-empty">
                    No orders yet.
                  </td>
                </tr>
              ) : (
                orders.map((order) => (
                  <tr key={order.id}>
                    <td>#{order.id}</td>
                    <td>
                      {order.customerName}
                      <div className="subtext">{order.customerEmail}</div>
                    </td>
                    <td>
                      {order.items.map((item) => (
                        <div key={item.productId}>
                          {item.productName} × {item.quantity}
                        </div>
                      ))}
                    </td>
                    <td>{currency(order.totalAmount)}</td>
                    <td>
                      <span className={`status-badge status-${order.status.toLowerCase()}`}>
                        {order.status}
                      </span>
                    </td>
                    <td>
                      {order.invoice ? (
                        <span>
                          Invoice #{order.invoice.id}
                          <div className="subtext">
                            {currency(order.invoice.amountPaid)} on {order.invoice.issuedAt}
                          </div>
                        </span>
                      ) : (
                        <span className="subtext">Not issued</span>
                      )}
                    </td>
                    <td>
                      {order.status === 'Reserved' ? (
                        <button className="btn btn-success btn-sm" onClick={() => markPaid(order)}>
                          Mark Paid &amp; Issue Invoice
                        </button>
                      ) : (
                        <span className="subtext">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'users' && (
        <div className="table-wrap panel">
          <h3>Registered Users</h3>
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="table-empty">
                    No users yet.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.id}</td>
                    <td>{u.name}</td>
                    <td>{u.email}</td>
                    <td>
                      <span className={`role-badge ${u.role}`}>{u.role}</span>
                    </td>
                    <td>{u.createdAt}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </section>
  );
}
