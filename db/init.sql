CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(180) UNIQUE NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'user',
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

CREATE UNIQUE INDEX IF NOT EXISTS uniq_confirmed_show_seat
  ON bookings (show_id, seat_id)
  WHERE status = 'CONFIRMED';

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(80) NOT NULL,
  booking_ref VARCHAR(80),
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  type VARCHAR(40) NOT NULL DEFAULT 'BOOKING_CONFIRMED',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS email_notifications (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(80) NOT NULL,
  to_email VARCHAR(180) NOT NULL,
  booking_ref VARCHAR(80),
  subject VARCHAR(200) NOT NULL,
  text_body TEXT NOT NULL,
  html_body TEXT NOT NULL,
  delivery_status VARCHAR(30) NOT NULL DEFAULT 'PREVIEW_OUTBOX',
  smtp_message_id VARCHAR(200),
  error_detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_notifications_user_created
  ON email_notifications (user_id, created_at DESC);

INSERT INTO movies (title, genre, language, duration_mins, rating)
VALUES
  ('Inception: IMAX Re-Release', 'Sci-Fi / Action', 'English', 148, 'UA'),
  ('Vikramaditya', 'Action / Thriller', 'Hindi', 155, 'UA'),
  ('Mumbai Monsoon', 'Drama / Musical', 'Marathi', 132, 'U'),
  ('Ramayana 2: The Legend', 'Action / Adventure / Drama', 'Hindi', 168, 'U'),
  ('Neon Horizon', 'Sci-Fi / Mystery / Thriller', 'English', 142, 'UA')
ON CONFLICT DO NOTHING;

INSERT INTO theatres (name, city, total_screens)
VALUES
  ('PVR ICON Phoenix Palladium', 'Mumbai', 6),
  ('INOX Inorbit Mall', 'Mumbai', 5),
  ('Cinepolis VR Mall', 'Nagpur', 6)
ON CONFLICT DO NOTHING;

INSERT INTO shows (movie_id, theatre_id, screen_name, show_time, price)
VALUES
  (1, 1, 'IMAX-1', NOW() + INTERVAL '2 hours', 450.00),
  (1, 1, 'IMAX-1', NOW() + INTERVAL '6 hours', 480.00),
  (1, 2, 'Screen-3', NOW() + INTERVAL '4 hours', 350.00),
  (1, 3, 'IMAX-Nagpur', NOW() + INTERVAL '26 hours', 420.00),
  (2, 1, 'Screen-2', NOW() + INTERVAL '3 hours', 300.00),
  (2, 2, 'Audi-2', NOW() + INTERVAL '7 hours', 280.00),
  (2, 3, 'Screen-1', NOW() + INTERVAL '27 hours', 260.00),
  (3, 2, 'Audi-1', NOW() + INTERVAL '5 hours', 250.00),
  (3, 1, 'Screen-4', NOW() + INTERVAL '28 hours', 270.00),
  (4, 3, 'IMAX-Nagpur', NOW() + INTERVAL '2 hours', 380.00),
  (4, 1, 'IMAX-2', NOW() + INTERVAL '5 hours', 420.00),
  (4, 2, 'Audi-3', NOW() + INTERVAL '29 hours', 340.00),
  (5, 3, 'Screen-3', NOW() + INTERVAL '6 hours', 320.00),
  (5, 1, 'Screen-5', NOW() + INTERVAL '26 hours', 350.00)
ON CONFLICT DO NOTHING;
