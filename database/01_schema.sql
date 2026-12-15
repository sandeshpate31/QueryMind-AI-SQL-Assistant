DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS order_items CASCADE;
DROP TABLE IF EXISTS orders CASCADE;
DROP TABLE IF EXISTS products CASCADE;
DROP TABLE IF EXISTS categories CASCADE;
DROP TABLE IF EXISTS customers CASCADE;

CREATE TABLE categories (
    category_id   SERIAL PRIMARY KEY,
    name          VARCHAR(60)  NOT NULL UNIQUE,
    description   VARCHAR(255)
);

CREATE TABLE customers (
    customer_id   SERIAL PRIMARY KEY,
    first_name    VARCHAR(50)  NOT NULL,
    last_name     VARCHAR(50)  NOT NULL,
    email         VARCHAR(120) NOT NULL UNIQUE,
    phone         VARCHAR(20),
    city          VARCHAR(60)  NOT NULL,
    state         VARCHAR(60)  NOT NULL,
    signup_date   DATE         NOT NULL,
    is_premium    BOOLEAN      NOT NULL DEFAULT FALSE
);

CREATE TABLE products (
    product_id     SERIAL PRIMARY KEY,
    category_id    INTEGER      NOT NULL REFERENCES categories(category_id),
    name           VARCHAR(120) NOT NULL,
    sku            VARCHAR(30)  NOT NULL UNIQUE,
    brand          VARCHAR(60),
    price          NUMERIC(10,2) NOT NULL CHECK (price >= 0),
    stock_quantity INTEGER      NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
    rating         NUMERIC(2,1) CHECK (rating BETWEEN 0 AND 5),
    is_active      BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE TABLE orders (
    order_id       SERIAL PRIMARY KEY,
    customer_id    INTEGER      NOT NULL REFERENCES customers(customer_id),
    order_date     TIMESTAMP    NOT NULL,
    status         VARCHAR(20)  NOT NULL
                   CHECK (status IN ('pending', 'processing', 'shipped', 'delivered', 'cancelled', 'returned')),
    shipping_city  VARCHAR(60)  NOT NULL,
    total_amount   NUMERIC(12,2) NOT NULL DEFAULT 0
);

CREATE TABLE order_items (
    order_item_id  SERIAL PRIMARY KEY,
    order_id       INTEGER      NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    product_id     INTEGER      NOT NULL REFERENCES products(product_id),
    quantity       INTEGER      NOT NULL CHECK (quantity > 0),
    unit_price     NUMERIC(10,2) NOT NULL,
    discount_pct   NUMERIC(5,2) NOT NULL DEFAULT 0
);

CREATE TABLE payments (
    payment_id     SERIAL PRIMARY KEY,
    order_id       INTEGER      NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
    payment_date   TIMESTAMP    NOT NULL,
    amount         NUMERIC(12,2) NOT NULL,
    method         VARCHAR(30)  NOT NULL
                   CHECK (method IN ('UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Cash on Delivery', 'Wallet')),
    status         VARCHAR(20)  NOT NULL
                   CHECK (status IN ('success', 'failed', 'refunded', 'pending'))
);

CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_orders_customer ON orders(customer_id);
CREATE INDEX idx_orders_date ON orders(order_date);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_items_product ON order_items(product_id);
CREATE INDEX idx_payments_order ON payments(order_id);

COMMENT ON TABLE customers IS 'Registered shoppers of the store';
COMMENT ON TABLE categories IS 'Product categories';
COMMENT ON TABLE products IS 'Items sold in the store, price in INR';
COMMENT ON TABLE orders IS 'One row per customer order, total_amount in INR';
COMMENT ON TABLE order_items IS 'Line items of each order';
COMMENT ON TABLE payments IS 'Payment attempts made against orders';
