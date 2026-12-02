CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(180) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS movies (
  id SERIAL PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  genre VARCHAR(80) NOT NULL,
  language VARCHAR(60) NOT NULL,
  duration_mins INT NOT NULL,
  rating VARCHAR(20) NOT NULL DEFAULT 'UA',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS theatres (
  id SERIAL PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  city VARCHAR(100) NOT NULL,
  total_screens INT NOT NULL DEFAULT 4,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS shows (
  id SERIAL PRIMARY KEY,
  movie_id INT NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
  theatre_id INT NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
  screen_name VARCHAR(50) NOT NULL,
  show_time TIMESTAMPTZ NOT NULL,
  price NUMERIC(10, 2) NOT NULL DEFAULT 250.00
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  booking_ref VARCHAR(80) NOT NULL,
  user_id VARCHAR(80) NOT NULL,
  amount NUMERIC(10, 2) NOT NULL,
  method VARCHAR(40) NOT NULL DEFAULT 'UPI',
  status VARCHAR(30) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bookings (
  id SERIAL PRIMARY KEY,
  booking_ref VARCHAR(80) UNIQUE NOT NULL,
  show_id INT NOT NULL REFERENCES shows(id),
  seat_id VARCHAR(20) NOT NULL,
  user_id VARCHAR(80) NOT NULL,
  payment_id INT REFERENCES payments(id),
  amount NUMERIC(10, 2) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'CONFIRMED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO movies (title, genre, language, duration_mins, rating)
VALUES
  ('Inception: IMAX Re-Release', 'Sci-Fi / Action', 'English', 148, 'UA'),
  ('Vikramaditya', 'Action / Thriller', 'Hindi', 155, 'UA'),
  ('Mumbai Monsoon', 'Drama', 'Marathi', 132, 'U')
ON CONFLICT DO NOTHING;

INSERT INTO theatres (name, city, total_screens)
VALUES
  ('PVR ICON Phoenix Palladium', 'Mumbai', 6),
  ('INOX Inorbit Mall', 'Mumbai', 5)
ON CONFLICT DO NOTHING;

INSERT INTO shows (movie_id, theatre_id, screen_name, show_time, price)
VALUES
  (1, 1, 'IMAX-1', NOW() + INTERVAL '3 hours', 450.00),
  (2, 1, 'Screen-2', NOW() + INTERVAL '4 hours', 300.00),
  (3, 2, 'Audi-1', NOW() + INTERVAL '5 hours', 250.00)
ON CONFLICT DO NOTHING;
