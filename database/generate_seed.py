import random
from datetime import date, datetime, timedelta
from pathlib import Path

OUT = Path(__file__).parent / "02_seed.sql"

FIRST = ["Aanya", "Kabir", "Meher", "Vihaan", "Ira", "Reyansh", "Myra", "Advik", "Saanvi", "Ishaan",
         "Anika", "Arnav", "Prisha", "Dhruv", "Kiara", "Shaurya", "Navya", "Atharv", "Zoya", "Ayaan",
         "Tara", "Rudra", "Avni", "Krish", "Siya", "Laksh", "Pihu", "Neil", "Aadhya", "Veer",
         "Ishita", "Arjun", "Riddhi", "Samar", "Mahira", "Kian", "Trisha", "Yuvan", "Anvi", "Hriday"]
LAST = ["Malhotra", "Bansal", "Sengupta", "Rathore", "Kohli", "Menon", "Saxena", "Chopra", "Bhatt", "Dutta",
        "Khanna", "Pillai", "Ahuja", "Sethi", "Mathur", "Naidu", "Grover", "Banerjee", "Arora", "Tiwari",
        "Kapadia", "Hegde", "Rastogi", "Bhalla", "Chatterjee", "Desai", "Agarwal", "Sood", "Bajwa", "Krishnan"]
PLACES = [("Mumbai", "Maharashtra"), ("Pune", "Maharashtra"), ("Nagpur", "Maharashtra"), ("Delhi", "Delhi"),
          ("Bengaluru", "Karnataka"), ("Mysuru", "Karnataka"), ("Hyderabad", "Telangana"), ("Chennai", "Tamil Nadu"),
          ("Coimbatore", "Tamil Nadu"), ("Kolkata", "West Bengal"), ("Ahmedabad", "Gujarat"), ("Surat", "Gujarat"),
          ("Jaipur", "Rajasthan"), ("Lucknow", "Uttar Pradesh"), ("Kochi", "Kerala"), ("Indore", "Madhya Pradesh"),
          ("Chandigarh", "Punjab"), ("Bhubaneswar", "Odisha")]
CITY_WEIGHTS = [16, 9, 3, 14, 13, 2, 9, 8, 3, 7, 5, 3, 4, 4, 3, 3, 2, 2]

CATALOG = {
    "Smartphones": ("Phones and accessories", ["Samsung", "Apple", "OnePlus", "Xiaomi", "Realme", "Motorola"],
                    ["Galaxy A55", "iPhone 15", "Nord CE4", "Redmi Note 13", "Narzo 70", "Edge 50", "Galaxy S24",
                     "iPhone 16 Pro", "OnePlus 12R", "Poco X6"], (11999, 129999)),
    "Laptops": ("Laptops and notebooks", ["HP", "Dell", "Lenovo", "Asus", "Acer", "Apple"],
                ["Pavilion 15", "Inspiron 14", "IdeaPad Slim 5", "Vivobook 16", "Aspire 7", "MacBook Air M3",
                 "Omen 16", "ThinkPad E14", "TUF Gaming F15", "Nitro V"], (38999, 164999)),
    "Audio": ("Headphones, earbuds and speakers", ["boAt", "Sony", "JBL", "Noise", "Bose"],
              ["Airdopes 141", "WH-1000XM5", "Flip 6", "Buds VS104", "QuietComfort Ultra", "Rockerz 450",
               "Tune 770NC", "SRS-XB100"], (999, 34999)),
    "Wearables": ("Smartwatches and fitness bands", ["Noise", "Fire-Boltt", "Amazfit", "Apple", "Samsung"],
                  ["ColorFit Pro 5", "Phoenix Ultra", "GTS 4 Mini", "Watch SE", "Galaxy Watch 6", "Band 8"],
                  (1499, 32999)),
    "Home Appliances": ("Kitchen and home appliances", ["Philips", "Prestige", "Bajaj", "LG", "Havells"],
                        ["Air Fryer HD9200", "Induction PIC 3.0", "Mixer Grinder 750W", "Microwave 28L",
                         "Room Heater", "Water Purifier RO", "Steam Iron"], (1299, 24999)),
    "Fashion": ("Clothing and footwear", ["Levi's", "Puma", "Allen Solly", "Bata", "H&M", "Nike"],
                ["Slim Fit Jeans", "Running Shoes", "Formal Shirt", "Leather Loafers", "Hoodie", "Track Pants",
                 "Polo T-Shirt", "Sneakers"], (499, 7999)),
    "Books": ("Printed books", ["Penguin", "HarperCollins", "O'Reilly", "Rupa", "Pearson"],
              ["Atomic Habits", "Clean Code", "The Psychology of Money", "Python Crash Course",
               "Rich Dad Poor Dad", "Database System Concepts", "Ikigai", "Designing Data-Intensive Applications"],
              (199, 1899)),
    "Beauty": ("Skincare and personal care", ["Lakme", "Mamaearth", "Nivea", "Minimalist", "The Derma Co"],
               ["Sunscreen SPF 50", "Vitamin C Serum", "Face Wash", "Moisturiser", "Hair Oil", "Lip Balm"],
               (149, 1499)),
    "Sports": ("Sports and fitness gear", ["Decathlon", "Nivia", "Cosco", "Yonex", "SG"],
               ["Yoga Mat", "Football Size 5", "Badminton Racket", "Dumbbell Set 10kg", "Cricket Bat",
                "Cycling Helmet", "Skipping Rope"], (299, 8999)),
    "Gaming": ("Consoles and gaming accessories", ["Sony", "Microsoft", "Logitech", "Razer", "Redragon"],
               ["PS5 DualSense", "Xbox Wireless Controller", "G502 Mouse", "BlackWidow Keyboard", "Gaming Headset",
                "PS5 Slim Console", "Mouse Pad XL"], (799, 54999)),
}

METHODS = ["UPI", "Credit Card", "Debit Card", "Net Banking", "Cash on Delivery", "Wallet"]
METHOD_WEIGHTS = [44, 18, 12, 7, 14, 5]


def q(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, (date, datetime)):
        return f"'{v.isoformat(sep=' ') if isinstance(v, datetime) else v.isoformat()}'"
    return "'" + str(v).replace("'", "''") + "'"


def insert(table, cols, rows, chunk=400):
    out = []
    for i in range(0, len(rows), chunk):
        values = ",\n".join("(" + ", ".join(q(v) for v in r) + ")" for r in rows[i:i + chunk])
        out.append(f"INSERT INTO {table} ({', '.join(cols)}) VALUES\n{values};")
    return "\n\n".join(out)


def build():
    rng = random.Random(2026)
    parts = ["BEGIN;"]

    categories = []
    for i, (name, (desc, *_)) in enumerate(CATALOG.items(), start=1):
        categories.append((i, name, desc))
    parts.append(insert("categories", ["category_id", "name", "description"], categories))

    products = []
    pid = 1
    for cat_id, (name, (_, brands, items, (lo, hi))) in enumerate(CATALOG.items(), start=1):
        for item in items:
            brand = rng.choice(brands)
            raw = rng.uniform(lo, hi)
            price = round(raw / 100) * 100 - 1 if raw > 1000 else round(raw / 10) * 10 - 1
            sku = f"{name[:3].upper()}-{pid:04d}"
            stock = rng.choice([0, 0, 3, 8]) if rng.random() < 0.08 else rng.randint(12, 400)
            rating = round(min(5.0, max(2.8, rng.gauss(4.1, 0.4))), 1)
            products.append((pid, cat_id, f"{brand} {item}", sku, brand, price, stock, rating, rng.random() > 0.05))
            pid += 1
    parts.append(insert("products", ["product_id", "category_id", "name", "sku", "brand", "price",
                                     "stock_quantity", "rating", "is_active"], products))

    customers = []
    used = set()
    for cid in range(1, 451):
        while True:
            first, last = rng.choice(FIRST), rng.choice(LAST)
            if (first, last) not in used or len(used) > 1100:
                used.add((first, last))
                break
        city, state = rng.choices(PLACES, weights=CITY_WEIGHTS)[0]
        email = f"{first.lower()}.{last.lower()}{cid}@{rng.choice(['gmail.com', 'outlook.com', 'yahoo.in'])}"
        phone = f"+91 {rng.choice('6789')}{rng.randint(100000000, 999999999)}"
        signup = date(2023, 6, 1) + timedelta(days=rng.randint(0, 820))
        customers.append((cid, first, last, email, phone, city, state, signup, rng.random() < 0.18))
    parts.append(insert("customers", ["customer_id", "first_name", "last_name", "email", "phone", "city",
                                      "state", "signup_date", "is_premium"], customers))

    activity = {c[0]: max(0.2, rng.expovariate(1 / 6)) for c in customers}
    popularity = {p[0]: rng.expovariate(1.0) + (0.6 if p[5] < 5000 else 0.15) for p in products}
    active_products = [p for p in products if p[8]]

    orders, items, payments = [], [], []
    oid = item_id = pay_id = 1
    end = datetime(2026, 11, 20)
    for cust in customers:
        cid, signup, city = cust[0], cust[7], cust[5]
        n_orders = min(40, int(activity[cid]))
        start = datetime.combine(signup, datetime.min.time())
        span = max(1, int((end - start).total_seconds()))
        for _ in range(n_orders):
            when = start + timedelta(seconds=rng.randint(0, span))
            if when.month in (10, 11) and rng.random() < 0.3:
                when = when.replace(hour=rng.randint(9, 23))
            age = (end - when).days
            if age < 3:
                status = rng.choice(["pending", "processing", "processing", "shipped"])
            elif age < 8:
                status = rng.choice(["processing", "shipped", "shipped", "delivered"])
            else:
                status = rng.choices(["delivered", "cancelled", "returned"], weights=[86, 9, 5])[0]
            ship_city = city if rng.random() > 0.1 else rng.choices(PLACES, weights=CITY_WEIGHTS)[0][0]

            total = 0.0
            chosen = rng.choices(active_products, weights=[popularity[p[0]] for p in active_products],
                                 k=rng.choices([1, 2, 3, 4], weights=[52, 28, 14, 6])[0])
            seen = set()
            for prod in chosen:
                if prod[0] in seen:
                    continue
                seen.add(prod[0])
                qty = 1 if prod[5] > 10000 else rng.choices([1, 2, 3], weights=[75, 18, 7])[0]
                disc = rng.choices([0, 5, 10, 15, 20], weights=[55, 15, 15, 8, 7])[0]
                line = prod[5] * qty * (1 - disc / 100)
                total += line
                items.append((item_id, oid, prod[0], qty, prod[5], disc))
                item_id += 1
            total = round(total, 2)
            orders.append((oid, cid, when.replace(microsecond=0), status, ship_city, total))

            method = rng.choices(METHODS, weights=METHOD_WEIGHTS)[0]
            pay_time = (when + timedelta(minutes=rng.randint(1, 30))).replace(microsecond=0)
            if method != "Cash on Delivery" and rng.random() < 0.06:
                payments.append((pay_id, oid, pay_time, total, method, "failed"))
                pay_id += 1
                pay_time += timedelta(minutes=rng.randint(2, 20))
                method = rng.choices(METHODS[:4], weights=[60, 20, 15, 5])[0]
            if status == "cancelled":
                pstatus = "refunded" if method != "Cash on Delivery" else "failed"
            elif status == "returned":
                pstatus = "refunded"
            elif method == "Cash on Delivery" and status != "delivered":
                pstatus = "pending"
            else:
                pstatus = "success"
            payments.append((pay_id, oid, pay_time, total, method, pstatus))
            pay_id += 1
            oid += 1

    orders.sort(key=lambda o: o[2])
    remap = {o[0]: i for i, o in enumerate(orders, start=1)}
    orders = [(remap[o[0]],) + o[1:] for o in orders]
    items = sorted(((i[0], remap[i[1]]) + i[2:] for i in items), key=lambda r: (r[1], r[0]))
    items = [(n,) + r[1:] for n, r in enumerate(items, start=1)]
    payments = sorted(((p[0], remap[p[1]]) + p[2:] for p in payments), key=lambda r: (r[2], r[0]))
    payments = [(n,) + r[1:] for n, r in enumerate(payments, start=1)]

    parts.append(insert("orders", ["order_id", "customer_id", "order_date", "status", "shipping_city",
                                   "total_amount"], orders))
    parts.append(insert("order_items", ["order_item_id", "order_id", "product_id", "quantity", "unit_price",
                                        "discount_pct"], items))
    parts.append(insert("payments", ["payment_id", "order_id", "payment_date", "amount", "method", "status"],
                        payments))

    for table, key in [("categories", "category_id"), ("products", "product_id"), ("customers", "customer_id"),
                       ("orders", "order_id"), ("order_items", "order_item_id"), ("payments", "payment_id")]:
        parts.append(f"SELECT setval(pg_get_serial_sequence('{table}', '{key}'), (SELECT MAX({key}) FROM {table}));")
    parts.append("COMMIT;")
    parts.append("ANALYZE;")

    OUT.write_text("\n\n".join(parts) + "\n", encoding="utf-8")
    print(f"categories={len(categories)} products={len(products)} customers={len(customers)} "
          f"orders={len(orders)} order_items={len(items)} payments={len(payments)}")


if __name__ == "__main__":
    build()
