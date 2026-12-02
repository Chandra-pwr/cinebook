import React, { useEffect, useMemo, useState } from 'react';
import cloudblitzLogo from './assets/cloudblitz-logo.jpg';
import { AdminDashboardView } from './components/AdminDashboard.jsx';
import { HeroRewardsArt, MoviePosterCard, SIDE_POSTER_IMAGES, TicketQrSvg } from './components/PosterArt.jsx';

const USER_NAV_ITEMS = [
  { path: '/', label: 'Home' },
  { path: '/movies', label: 'Movies' },
  { path: '/shows', label: 'Showtimes' },
  { path: '/theatres', label: 'Cinemas' },
  { path: '/bookings', label: 'My Tickets' },
];

const HERO_SLIDES = [
  {
    badge: 'CINEBOOK REWARDS',
    title: 'BROWSE. CHOOSE. BOOK.\nINSTANT M-TICKETS.',
    subtitle: 'Reserve your favorite cinema seats with a 5-minute checkout hold and zero hassle.',
    cta: 'Book Tickets Now',
    target: '/shows',
    bg: 'linear-gradient(120deg, #881337 0%, #be123c 48%, #e11d48 100%)',
  },
  {
    badge: 'IMAX LASER WEEKEND',
    title: 'BLOCKBUSTER SHOWS\nIN MUMBAI & NAGPUR',
    subtitle: 'Experience crystal-clear 4K laser projection and Dolby Atmos sound near you.',
    cta: 'Explore Cinemas',
    target: '/theatres',
    bg: 'linear-gradient(120deg, #1e1b4b 0%, #4338ca 55%, #0284c7 100%)',
  },
  {
    badge: 'WEEKEND OFFERS',
    title: 'BUY 1 GET 1 FREE\nON SELECT PREMIERES',
    subtitle: 'Pick your seats early for tonight’s top-rated IMAX and 4DX shows.',
    cta: 'Browse Movies',
    target: '/movies',
    bg: 'linear-gradient(120deg, #064e3b 0%, #047857 55%, #0f766e 100%)',
  },
];

function normalizePath(pathname) {
  if (!pathname || pathname === '/') return '/';
  if (pathname === '/auth' || pathname === '/admin') return pathname;
  return USER_NAV_ITEMS.some((n) => n.path === pathname) ? pathname : '/';
}

function formatTimer(seconds) {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function AuthGlassModal({ initialMode = 'signin', initialRole = 'user', onClose, onSuccess, notify }) {
  const [role, setRole] = useState(initialRole);
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        mode === 'signup'
          ? { name: name.trim(), email: email.trim(), password, role }
          : { email: email.trim(), password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not authenticate. Please check your details.');
        return;
      }

      if (mode === 'signin' && role === 'admin' && data.user?.role !== 'admin') {
        setError('This account is a regular User account. Switch to User Login or sign up as Admin.');
        return;
      }

      onSuccess({ user: data.user, token: data.token });
      const portalLabel = data.user?.role === 'admin' ? 'Admin Portal' : 'CineBook';
      notify(
        mode === 'signup'
          ? `Account created! Welcome to ${portalLabel}, ${data.user.name}.`
          : `Welcome back to ${portalLabel}, ${data.user.name}!`,
        'success'
      );
      onClose();
    } catch (_err) {
      setError('Unable to connect right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="cb-glass-backdrop" onClick={onClose}>
      <div className="cb-glass-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img src={cloudblitzLogo} alt="Cloudblitz Institute" className="cb-institute-logo cb-institute-logo-lg" />
            <div>
              <div style={{ fontSize: 11, letterSpacing: 1.5, opacity: 0.78, fontWeight: 700 }}>
                {role === 'admin' ? 'CLOUDBLITZ • ADMIN PORTAL' : 'CLOUDBLITZ • CINEBOOK'}
              </div>
              <h2 style={{ margin: '4px 0 0', fontSize: 22 }}>
                {mode === 'signup'
                  ? role === 'admin'
                    ? 'Create Admin Account'
                    : 'Create User Account'
                  : role === 'admin'
                    ? 'Admin Sign In'
                    : 'User Sign In'}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close login modal"
            style={{
              background: 'rgba(255,255,255,0.16)',
              border: '1px solid rgba(255,255,255,0.25)',
              color: '#fff',
              width: 32,
              height: 32,
              borderRadius: '50%',
              cursor: 'pointer',
              fontSize: 16,
            }}
          >
            ✕
          </button>
        </div>

        {/* User vs Admin Role Switcher */}
        <div className="cb-glass-tabs" style={{ marginBottom: 10 }}>
          <button
            type="button"
            className={`cb-glass-tab ${role === 'user' ? 'active' : ''}`}
            onClick={() => { setRole('user'); setError(''); }}
          >
            👤 User Login
          </button>
          <button
            type="button"
            className={`cb-glass-tab ${role === 'admin' ? 'active' : ''}`}
            onClick={() => { setRole('admin'); setError(''); }}
          >
            🛡️ Admin Login
          </button>
        </div>

        {/* Sign In vs Sign Up Tabs */}
        <div className="cb-glass-tabs">
          <button
            type="button"
            className={`cb-glass-tab ${mode === 'signin' ? 'active' : ''}`}
            onClick={() => { setMode('signin'); setError(''); }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`cb-glass-tab ${mode === 'signup' ? 'active' : ''}`}
            onClick={() => { setMode('signup'); setError(''); }}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          {mode === 'signup' && (
            <input
              className="cb-glass-input"
              placeholder={role === 'admin' ? 'Admin Full Name' : 'Full Name'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          )}
          <input
            className="cb-glass-input"
            type="email"
            placeholder="Email Address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            className="cb-glass-input"
            type="password"
            placeholder="Password (min 6 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
          />

          {error && (
            <div
              style={{
                background: 'rgba(220, 38, 38, 0.32)',
                border: '1px solid rgba(248, 113, 113, 0.65)',
                padding: '8px 12px',
                borderRadius: 8,
                fontSize: 13,
              }}
            >
              {error}
            </div>
          )}

          <button type="submit" className="cb-btn" style={{ width: '100%', padding: '12px 16px' }} disabled={submitting}>
            {submitting
              ? 'Please wait...'
              : mode === 'signup'
                ? `Sign Up as ${role === 'admin' ? 'Admin' : 'User'}`
                : `Sign In as ${role === 'admin' ? 'Admin' : 'User'}`}
          </button>
        </form>
      </div>
    </div>
  );
}

function FilteredMoviesGrid({ title, movies, search, onSelectMovie, headerAction }) {
  const [language, setLanguage] = useState('All');
  const [genre, setGenre] = useState('All');
  const [rating, setRating] = useState('All');
  const [sortBy, setSortBy] = useState('recommended');

  const languages = useMemo(() => ['All', ...new Set(movies.map((m) => m.language))], [movies]);
  const genres = useMemo(() => {
    const set = new Set();
    movies.forEach((m) =>
      String(m.genre || '')
        .split('/')
        .map((g) => g.trim())
        .filter(Boolean)
        .forEach((g) => set.add(g))
    );
    return ['All', ...set];
  }, [movies]);
  const ratings = useMemo(() => ['All', ...new Set(movies.map((m) => m.rating || 'UA'))], [movies]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = movies.filter((m) => {
      const langOk = language === 'All' || m.language === language;
      const genreOk =
        genre === 'All' ||
        String(m.genre || '')
          .toLowerCase()
          .includes(genre.toLowerCase());
      const ratingOk = rating === 'All' || (m.rating || 'UA') === rating;
      const searchOk =
        !q ||
        m.title.toLowerCase().includes(q) ||
        m.genre.toLowerCase().includes(q) ||
        m.language.toLowerCase().includes(q);
      return langOk && genreOk && ratingOk && searchOk;
    });
    if (sortBy === 'duration') return [...list].sort((a, b) => a.duration_mins - b.duration_mins);
    if (sortBy === 'title') return [...list].sort((a, b) => a.title.localeCompare(b.title));
    return list;
  }, [movies, search, language, genre, rating, sortBy]);

  const hasFilters = language !== 'All' || genre !== 'All' || rating !== 'All' || sortBy !== 'recommended';

  function resetFilters() {
    setLanguage('All');
    setGenre('All');
    setRating('All');
    setSortBy('recommended');
  }

  return (
    <div className="cb-container">
      <div className="cb-filter-bar">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <h2 className="cb-section-title">{title}</h2>
          <span style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
            ({filtered.length} of {movies.length})
          </span>
        </div>
        {headerAction}
      </div>

      <div className="cb-filter-panel">
        <div className="cb-filter-group">
          <span className="cb-filter-label">Language</span>
          <div className="cb-pills">
            {languages.map((lang) => (
              <button
                key={lang}
                className={`cb-pill ${language === lang ? 'active' : ''}`}
                onClick={() => setLanguage(lang)}
              >
                {lang}
              </button>
            ))}
          </div>
        </div>

        <div className="cb-filter-group">
          <span className="cb-filter-label">Genre</span>
          <div className="cb-pills">
            {genres.map((g) => (
              <button
                key={g}
                className={`cb-pill ${genre === g ? 'active' : ''}`}
                onClick={() => setGenre(g)}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div className="cb-filter-group">
          <span className="cb-filter-label">Rating</span>
          <div className="cb-pills">
            {ratings.map((r) => (
              <button
                key={r}
                className={`cb-pill ${rating === r ? 'active' : ''}`}
                onClick={() => setRating(r)}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="cb-filter-group">
          <select className="cb-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="recommended">Sort: Recommended</option>
            <option value="duration">Sort: Shortest First</option>
            <option value="title">Sort: Title (A–Z)</option>
          </select>
          {hasFilters && (
            <button className="cb-btn-outline" style={{ padding: '6px 12px', fontSize: 12 }} onClick={resetFilters}>
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="cb-card" style={{ textAlign: 'center', padding: '32px 20px' }}>
          <h3 style={{ marginTop: 0 }}>No movies match your selected filters</h3>
          <button className="cb-btn" onClick={resetFilters}>
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="cb-movie-grid">
          {filtered.map((m, idx) => (
            <MoviePosterCard key={m.id} movie={m} index={idx} onBook={onSelectMovie} />
          ))}
        </div>
      )}
    </div>
  );
}

function HomeExploreView({ movies, search, onSelectMovie, onNavigate }) {
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setSlideIdx((i) => (i + 1) % HERO_SLIDES.length), 5000);
    return () => clearInterval(id);
  }, []);

  const slide = HERO_SLIDES[slideIdx];

  return (
    <>
      <section className="cb-hero-strip">
        <div className="cb-hero-grid">
          <div
            className="cb-hero-side"
            style={{
              position: 'relative',
              overflow: 'hidden',
              backgroundImage: `linear-gradient(to top, rgba(9,9,11,0.92), rgba(9,9,11,0.35)), url(${SIDE_POSTER_IMAGES.left})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }}
          >
            <span className="cb-format-tag" style={{ width: 'fit-content', background: '#f84464' }}>
              NOW IN IMAX
            </span>
            <div>
              <h3 style={{ margin: '0 0 6px', fontSize: 18 }}>IMAX &amp; Dolby Atmos</h3>
              <p style={{ margin: 0, fontSize: 13, color: '#e2e8f0', lineHeight: 1.45 }}>
                Book front-row recliners &amp; weekend premieres near you.
              </p>
            </div>
            <button className="cb-btn" style={{ width: 'fit-content' }} onClick={() => onNavigate('/movies')}>
              Explore Movies
            </button>
          </div>

          <div className="cb-hero-main" style={{ background: slide.bg }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1.6, opacity: 0.9 }}>{slide.badge}</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  onClick={() => setSlideIdx((slideIdx - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)}
                  style={{ background: 'rgba(0,0,0,0.3)', border: 'none', color: '#fff', borderRadius: 6, padding: '2px 8px', cursor: 'pointer' }}
                >
                  &lsaquo;
                </button>
                <button
                  onClick={() => setSlideIdx((slideIdx + 1) % HERO_SLIDES.length)}
                  style={{ background: 'rgba(0,0,0,0.3)', border: 'none', color: '#fff', borderRadius: 6, padding: '2px 8px', cursor: 'pointer' }}
                >
                  &rsaquo;
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
              <div style={{ flex: 1 }}>
                <h1 style={{ margin: '6px 0', fontSize: 25, lineHeight: 1.15, whiteSpace: 'pre-line' }}>{slide.title}</h1>
                <p style={{ margin: 0, fontSize: 13, opacity: 0.92 }}>{slide.subtitle}</p>
              </div>
              <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}>
                <HeroRewardsArt />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <button
                className="cb-btn"
                style={{ background: '#ffffff', color: '#be123c' }}
                onClick={() => onNavigate(slide.target)}
              >
                {slide.cta}
              </button>
              <div className="cb-carousel-dots">
                {HERO_SLIDES.map((_, idx) => (
                  <button
                    key={idx}
                    className={`cb-dot ${idx === slideIdx ? 'active' : ''}`}
                    onClick={() => setSlideIdx(idx)}
                    aria-label={`Slide ${idx + 1}`}
                  />
                ))}
              </div>
            </div>
          </div>

          <div
            className="cb-hero-side"
            style={{
              position: 'relative',
              overflow: 'hidden',
              backgroundImage: `linear-gradient(to top, rgba(9,9,11,0.92), rgba(9,9,11,0.4)), url(${SIDE_POSTER_IMAGES.right})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }}
          >
            <span className="cb-format-tag" style={{ width: 'fit-content', background: '#0ea5e9' }}>
              CINEBOOK STREAM
            </span>
            <div>
              <h3 style={{ margin: '0 0 6px', fontSize: 18 }}>50% Off Premieres</h3>
              <p style={{ margin: 0, fontSize: 13, color: '#e2e8f0', lineHeight: 1.45 }}>
                5-minute exclusive seat hold while you complete checkout.
              </p>
            </div>
            <button className="cb-btn" style={{ width: 'fit-content' }} onClick={() => onNavigate('/shows')}>
              Book Now
            </button>
          </div>
        </div>
      </section>

      <FilteredMoviesGrid
        title="Recommended Movies"
        movies={movies}
        search={search}
        onSelectMovie={onSelectMovie}
        headerAction={
          <button className="cb-see-all" onClick={() => onNavigate('/movies')}>
            See All &rsaquo;
          </button>
        }
      />
    </>
  );
}

function ShowsBookingView({ user, movies, city, selectedMovieId, search, notify, onNavigate, onRequireAuth }) {
  const [shows, setShows] = useState([]);
  const [selectedDate, setSelectedDate] = useState('');
  const [priceFilter, setPriceFilter] = useState('all');
  const [selectedShow, setSelectedShow] = useState(null);
  const [seats, setSeats] = useState([]);
  const [selectedSeatObj, setSelectedSeatObj] = useState(null);
  const [ttlSeconds, setTtlSeconds] = useState(0);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [busy, setBusy] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);

  const activeUserId = user?.email || 'guest-user';
  const CONVENIENCE_FEE = 35;

  const activeMovie = useMemo(
    () => movies.find((m) => m.id === selectedMovieId) || null,
    [movies, selectedMovieId]
  );

  useEffect(() => {
    const query = selectedMovieId ? `?movieId=${selectedMovieId}` : '';
    fetch(`/api/shows${query}`)
      .then((r) => r.json())
      .then((data) => {
        const list = data.shows || [];
        setShows(list);
        if (list[0]) {
          setSelectedDate(new Date(list[0].show_time).toDateString());
        } else {
          setSelectedShow(null);
          setSeats([]);
        }
      })
      .catch(() => notify('Unable to load showtimes right now', 'error'));
  }, [selectedMovieId]);

  useEffect(() => {
    if (ttlSeconds <= 0) return;
    const timer = setInterval(() => {
      setTtlSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [ttlSeconds]);

  const cityAndSearchShows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shows.filter((s) => {
      const cityOk = city === 'All Cities' || (s.city || '').toLowerCase() === city.toLowerCase();
      const searchOk =
        !q ||
        s.movie_title.toLowerCase().includes(q) ||
        s.theatre_name.toLowerCase().includes(q) ||
        (s.city || '').toLowerCase().includes(q);
      return cityOk && searchOk;
    });
  }, [shows, city, search]);

  const dateOptions = useMemo(() => {
    const seen = new Set();
    const list = [];
    cityAndSearchShows.forEach((s) => {
      const key = new Date(s.show_time).toDateString();
      if (!seen.has(key)) {
        seen.add(key);
        const dt = new Date(s.show_time);
        list.push({
          key,
          day: dt.toLocaleDateString([], { weekday: 'short' }).toUpperCase(),
          num: dt.toLocaleDateString([], { day: '2-digit' }),
          mon: dt.toLocaleDateString([], { month: 'short' }).toUpperCase(),
        });
      }
    });
    return list;
  }, [cityAndSearchShows]);

  useEffect(() => {
    if (dateOptions.length > 0 && !dateOptions.some((d) => d.key === selectedDate)) {
      setSelectedDate(dateOptions[0].key);
    }
  }, [dateOptions, selectedDate]);

  const showsForDate = useMemo(
    () =>
      cityAndSearchShows.filter((s) => {
        const dateOk = !selectedDate || new Date(s.show_time).toDateString() === selectedDate;
        const p = Number(s.price);
        const priceOk = priceFilter === 'all' || (priceFilter === 'budget' ? p < 350 : p >= 350);
        return dateOk && priceOk;
      }),
    [cityAndSearchShows, selectedDate, priceFilter]
  );

  const groupedByTheatre = useMemo(() => {
    const map = new Map();
    showsForDate.forEach((s) => {
      const k = `${s.theatre_id}-${s.theatre_name}`;
      if (!map.has(k)) {
        map.set(k, { theatreId: s.theatre_id, theatreName: s.theatre_name, city: s.city, shows: [] });
      }
      map.get(k).shows.push(s);
    });
    return Array.from(map.values());
  }, [showsForDate]);

  useEffect(() => {
    if (showsForDate.length > 0 && (!selectedShow || !showsForDate.some((s) => s.id === selectedShow.id))) {
      selectShow(showsForDate[0]);
    }
  }, [showsForDate]);

  useEffect(() => {
    if (!selectedShow?.id) {
      setLiveConnected(false);
      return;
    }
    const es = new EventSource(`/api/seats/stream/${selectedShow.id}`);
    es.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'CONNECTED') {
          setLiveConnected(true);
          return;
        }
        setSeats((prev) =>
          prev.map((s) => {
            if (s.seatId !== msg.seatId) return s;
            if (msg.type === 'LOCKED') return { ...s, status: 'LOCKED', lockedBy: msg.userId };
            if (msg.type === 'RELEASED') return { ...s, status: 'AVAILABLE', lockedBy: null };
            if (msg.type === 'BOOKED') return { ...s, status: 'BOOKED', lockedBy: null };
            return s;
          })
        );
        if (msg.type === 'BOOKED' && msg.userId !== activeUserId) {
          setSelectedSeatObj((curr) => {
            if (curr?.seatId === msg.seatId) {
              setTtlSeconds(0);
              return null;
            }
            return curr;
          });
        }
      } catch (_e) {
        // ignore malformed SSE frame
      }
    };
    es.onerror = () => setLiveConnected(false);
    return () => {
      es.close();
      setLiveConnected(false);
    };
  }, [selectedShow?.id, activeUserId]);

  function selectShow(show) {
    setSelectedShow(show);
    setSelectedSeatObj(null);
    setTtlSeconds(0);
    setConfirmedBooking(null);
    fetch(`/api/shows/${show.id}/seats`)
      .then((r) => r.json())
      .then((data) => setSeats(data.seats || []))
      .catch(() => notify('Failed to load seats', 'error'));
  }

  async function lockSeat(seat) {
    if (!user) {
      notify('Please sign in or create an account to reserve seats', 'info');
      onRequireAuth();
      return;
    }
    if (!selectedShow || busy) return;
    setBusy(true);
    try {
      if (selectedSeatObj && selectedSeatObj.seatId !== seat.seatId) {
        await fetch('/api/seats/lock', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ showId: selectedShow.id, seatId: selectedSeatObj.seatId, userId: activeUserId }),
        });
      }
      const res = await fetch('/api/seats/lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ showId: selectedShow.id, seatId: seat.seatId, userId: activeUserId }),
      });
      const data = await res.json();
      if (res.ok) {
        setSelectedSeatObj(seat);
        setTtlSeconds(data.ttlSeconds || 300);
        notify(`Seat ${seat.seatId} (${seat.tier}) reserved for 5 minutes`, 'success');
      } else {
        notify('This seat is currently selected by another moviegoer.', 'error');
        selectShow(selectedShow);
      }
    } finally {
      setBusy(false);
    }
  }

  async function releaseLock() {
    if (!selectedShow || !selectedSeatObj) return;
    const res = await fetch('/api/seats/lock', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ showId: selectedShow.id, seatId: selectedSeatObj.seatId, userId: activeUserId }),
    });
    if (res.ok) {
      notify(`Seat ${selectedSeatObj.seatId} released`, 'info');
      setSelectedSeatObj(null);
      setTtlSeconds(0);
      selectShow(selectedShow);
    }
  }

  async function confirmBooking() {
    if (!selectedShow || !selectedSeatObj || busy) return;
    setBusy(true);
    const totalAmount = Number(selectedSeatObj.price) + CONVENIENCE_FEE;
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          showId: selectedShow.id,
          seatId: selectedSeatObj.seatId,
          userId: activeUserId,
          userEmail: user?.email || '',
          amount: totalAmount,
          method: paymentMethod,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setConfirmedBooking(data.booking);
        setPaymentModalOpen(false);
        setTtlSeconds(0);
        notify(`Booking confirmed! Ticket ${data.booking.booking_ref}`, 'success');
        selectShow(selectedShow);
      } else {
        notify(data.error || 'Booking could not be completed', 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  const tiers = [
    { name: 'RECLINER', label: 'RECLINER', seats: seats.filter((s) => s.row === 'A') },
    { name: 'EXECUTIVE', label: 'EXECUTIVE', seats: seats.filter((s) => s.row === 'B') },
    { name: 'CLASSIC', label: 'CLASSIC', seats: seats.filter((s) => s.row === 'C') },
  ];

  return (
    <>
      {activeMovie && (
        <section className="cb-movie-banner">
          <div style={{ maxWidth: 1240, margin: '0 auto', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
            <div>
              <h1 style={{ margin: '0 0 8px', fontSize: 28 }}>{activeMovie.title}</h1>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 13 }}>
                <span className="cb-format-tag">{activeMovie.rating}</span>
                <span className="cb-format-tag">{activeMovie.language}</span>
                <span className="cb-format-tag">{activeMovie.genre}</span>
                <span className="cb-format-tag">{activeMovie.duration_mins} mins</span>
              </div>
            </div>
            <button className="cb-btn-outline" onClick={() => onNavigate('/shows')}>
              All Movies &amp; Showtimes
            </button>
          </div>
        </section>
      )}

      <div className="cb-container">
        <div className="cb-section-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h2 className="cb-section-title">
            {activeMovie ? `${activeMovie.title} — Showtimes` : 'Showtimes & Cinemas'} ({city})
          </h2>
          <div className="cb-pills">
            {[
              { id: 'all', label: 'All Prices' },
              { id: 'budget', label: 'Under ₹350' },
              { id: 'premium', label: 'Premium ₹350+' },
            ].map((pf) => (
              <button
                key={pf.id}
                className={`cb-pill ${priceFilter === pf.id ? 'active' : ''}`}
                onClick={() => setPriceFilter(pf.id)}
              >
                {pf.label}
              </button>
            ))}
          </div>
        </div>

        <div className="cb-date-strip">
          {dateOptions.map((d) => (
            <button
              key={d.key}
              className={`cb-date-pill ${selectedDate === d.key ? 'active' : ''}`}
              onClick={() => setSelectedDate(d.key)}
            >
              <div style={{ fontSize: 10, opacity: 0.85 }}>{d.day}</div>
              <div style={{ fontSize: 17 }}>{d.num}</div>
              <div style={{ fontSize: 10, opacity: 0.85 }}>{d.mon}</div>
            </button>
          ))}
        </div>

        <div style={{ display: 'grid', gap: 12, marginBottom: 24 }}>
          {groupedByTheatre.length === 0 ? (
            <div className="cb-card">No shows available for {city} on this date. Switch city to All Cities above!</div>
          ) : (
            groupedByTheatre.map((theatre) => (
              <div key={theatre.theatreId} className="cb-cinema-row">
                <div>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>{theatre.theatreName}</div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                    {theatre.city} • 📱 M-Ticket • 🍿 Food &amp; Beverage
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {theatre.shows.map((show) => (
                    <button
                      key={show.id}
                      onClick={() => selectShow(show)}
                      className={`cb-time-chip ${selectedShow?.id === show.id ? 'active' : ''}`}
                    >
                      <div>{new Date(show.show_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                      <div style={{ fontSize: 10, opacity: 0.85 }}>
                        {!activeMovie ? `${show.movie_title} • ` : ''}{show.screen_name}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {selectedShow && (
          <div className="cb-card" style={{ textAlign: 'center', marginBottom: 20 }}>
            <h3 style={{ margin: '0 0 4px' }}>
              {selectedShow.movie_title} — {selectedShow.theatre_name} ({selectedShow.screen_name})
            </h3>
            <div style={{ fontSize: 13, color: '#64748b', marginBottom: 14, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span>{new Date(selectedShow.show_time).toLocaleString([], { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              {liveConnected && (
                <span style={{ fontSize: 11, fontWeight: 700, color: '#166534', background: '#dcfce7', padding: '2px 8px', borderRadius: 999 }}>
                  ● Live Seat Sync
                </span>
              )}
            </div>

            {selectedSeatObj && ttlSeconds > 0 && (
              <div className="cb-ttl-banner">
                <span className="cb-pulse-dot" />
                <span>Seat {selectedSeatObj.seatId} reserved for {formatTimer(ttlSeconds)}</span>
                <button
                  onClick={releaseLock}
                  style={{ background: 'none', border: 'none', color: '#b91c1c', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline' }}
                >
                  Change Seat
                </button>
              </div>
            )}

            <div className="cb-screen-bar">ALL EYES THIS WAY PLEASE</div>

            {tiers.map((tier) => {
              const tierPrice = tier.seats[0]?.price;
              const isHeldByOther = (s) => s.status === 'LOCKED' && s.lockedBy !== activeUserId;
              return (
                <div key={tier.name} style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 8 }}>
                    {tier.label} {tierPrice ? `• INR ${tierPrice}` : ''}
                  </div>
                  <div className="cb-seat-row" style={{ flexWrap: 'wrap' }}>
                    <span className="cb-row-label">{tier.seats[0]?.row || ''}</span>
                    {tier.seats.map((s) => {
                      const isMine = selectedSeatObj?.seatId === s.seatId || (s.status === 'LOCKED' && s.lockedBy === activeUserId);
                      const disabled = s.status === 'BOOKED' || isHeldByOther(s);
                      const cls =
                        s.status === 'BOOKED'
                          ? 'booked'
                          : isMine
                            ? 'selected'
                            : s.status === 'LOCKED'
                              ? 'locked'
                              : '';
                      return (
                        <button
                          key={s.seatId}
                          disabled={disabled}
                          onClick={() => lockSeat(s)}
                          className={`cb-seat ${cls}`}
                        >
                          {s.seatId}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 18, fontSize: 12, color: '#64748b', marginBottom: 18 }}>
              <span>▢ Available</span>
              <span style={{ color: '#16a34a', fontWeight: 700 }}>■ Selected</span>
              <span style={{ color: '#b45309', fontWeight: 700 }}>■ Held</span>
              <span style={{ color: '#94a3b8' }}>■ Sold</span>
            </div>

            {selectedSeatObj && (
              <button onClick={() => setPaymentModalOpen(true)} className="cb-btn">
                Pay INR {Number(selectedSeatObj.price) + CONVENIENCE_FEE} (Seat {selectedSeatObj.seatId})
              </button>
            )}
          </div>
        )}

        {confirmedBooking && (
          <div className="cb-ticket">
            <div className="cb-ticket-main">
              <span style={{ background: '#dcfce7', color: '#166534', padding: '4px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700 }}>
                TICKET CONFIRMED
              </span>
              <h3 style={{ margin: '10px 0 4px' }}>{confirmedBooking.booking_ref}</h3>
              <p style={{ margin: 0, fontSize: 14, color: '#475569' }}>
                Seat <strong>{confirmedBooking.seat_id}</strong> • Total Paid INR {confirmedBooking.amount}
              </p>
            </div>
            <div className="cb-ticket-stub">
              <TicketQrSvg code={confirmedBooking.booking_ref} />
              <span style={{ fontSize: 11, fontWeight: 700, color: '#475569' }}>M-TICKET</span>
            </div>
          </div>
        )}

        {paymentModalOpen && selectedShow && selectedSeatObj && (
          <div className="cb-modal-backdrop" onClick={() => setPaymentModalOpen(false)}>
            <div className="cb-modal" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>Order Summary &amp; Payment</h3>

              <div className="cb-summary-box">
                <div className="cb-summary-row">
                  <span>{selectedShow.movie_title} ({selectedSeatObj.seatId} • {selectedSeatObj.tier})</span>
                  <strong>INR {selectedSeatObj.price}</strong>
                </div>
                <div className="cb-summary-row" style={{ color: '#64748b' }}>
                  <span>Convenience Fee</span>
                  <span>INR {CONVENIENCE_FEE}</span>
                </div>
                <div className="cb-summary-row" style={{ borderTop: '1px solid #e2e8f0', paddingTop: 8, marginTop: 6, marginBottom: 0, fontSize: 15 }}>
                  <strong>Total Payable</strong>
                  <strong style={{ color: '#f84464' }}>INR {Number(selectedSeatObj.price) + CONVENIENCE_FEE}</strong>
                </div>
              </div>

              <div style={{ display: 'grid', gap: 8, marginBottom: 18 }}>
                {['UPI', 'Credit / Debit Card', 'NetBanking'].map((m) => (
                  <label
                    key={m}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: 10,
                      borderRadius: 8,
                      border: paymentMethod === m ? '1.5px solid #f84464' : '1px solid #e5e7eb',
                      cursor: 'pointer',
                    }}
                  >
                    <input type="radio" name="method" checked={paymentMethod === m} onChange={() => setPaymentMethod(m)} />
                    <span style={{ fontWeight: 600, fontSize: 14 }}>{m}</span>
                  </label>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button className="cb-btn-outline" onClick={() => setPaymentModalOpen(false)}>
                  Cancel
                </button>
                <button className="cb-btn" onClick={confirmBooking} disabled={busy}>
                  {busy ? 'Confirming...' : `Pay INR ${Number(selectedSeatObj.price) + CONVENIENCE_FEE}`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function MoviesView({ movies, search, onSelectMovie }) {
  return <FilteredMoviesGrid title="Movies in Cinemas" movies={movies} search={search} onSelectMovie={onSelectMovie} />;
}

function TheatresView({ city, onNavigate }) {
  const [theatres, setTheatres] = useState([]);

  useEffect(() => {
    fetch('/api/theatres').then((r) => r.json()).then((d) => setTheatres(d.theatres || []));
  }, []);

  const visible = city === 'All Cities' ? theatres : theatres.filter((t) => t.city.toLowerCase() === city.toLowerCase());

  return (
    <div className="cb-container">
      <h2 className="cb-section-title" style={{ marginBottom: 16 }}>Cinemas &amp; Multiplexes ({city})</h2>
      <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        {visible.map((t) => (
          <div key={t.id} className="cb-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 16 }}>{t.name}</strong>
                <span style={{ fontSize: 11, background: '#fee2e2', color: '#be123c', padding: '3px 8px', borderRadius: 999, fontWeight: 700 }}>
                  {t.city}
                </span>
              </div>
              <div style={{ fontSize: 13, color: '#64748b', marginTop: 8 }}>{t.total_screens} Screens • Dolby Atmos • M-Ticket</div>
            </div>
            <button className="cb-btn-outline" style={{ width: 'fit-content' }} onClick={() => onNavigate('/shows')}>
              View Showtimes
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function BookingsView({ user, onRequireAuth }) {
  const [bookings, setBookings] = useState([]);
  const [emailsByRef, setEmailsByRef] = useState({});
  const [previewEmail, setPreviewEmail] = useState(null);

  useEffect(() => {
    if (!user?.email) {
      setBookings([]);
      setEmailsByRef({});
      return;
    }
    const key = encodeURIComponent(user.email);
    fetch(`/api/bookings/${key}`)
      .then((r) => r.json())
      .then((d) => setBookings(d.bookings || []));
    fetch(`/api/bookings/emails/${key}`)
      .then((r) => r.json())
      .then((d) => {
        const map = {};
        for (const em of d.emails || []) {
          if (em.booking_ref) map[em.booking_ref] = em;
        }
        setEmailsByRef(map);
      })
      .catch(() => {});
  }, [user]);

  if (!user) {
    return (
      <div className="cb-container">
        <div className="cb-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
          <h3 style={{ marginTop: 0 }}>Sign in to view your M-Tickets</h3>
          <p style={{ color: '#64748b', fontSize: 14 }}>Your confirmed movie tickets and booking history appear here.</p>
          <button className="cb-btn" onClick={onRequireAuth}>
            Sign In / Sign Up
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="cb-container">
      <h2 className="cb-section-title" style={{ marginBottom: 16 }}>My Tickets ({user.name})</h2>
      {bookings.length === 0 ? (
        <div className="cb-card">No tickets booked yet. Pick a movie from Home to reserve your seats!</div>
      ) : (
        <div style={{ display: 'grid', gap: 14 }}>
          {bookings.map((b) => {
            const emailInfo = emailsByRef[b.booking_ref];
            return (
              <div key={b.id} className="cb-ticket">
                <div className="cb-ticket-main">
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ background: '#dcfce7', color: '#166534', padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700 }}>
                      {b.status}
                    </span>
                    {emailInfo && (
                      <button
                        type="button"
                        className="cb-btn-outline"
                        style={{ padding: '2px 9px', fontSize: 11 }}
                        onClick={() => setPreviewEmail(emailInfo)}
                      >
                        📧 {emailInfo.delivery_status === 'SENT' ? 'Emailed' : 'View Ticket Email'}
                      </button>
                    )}
                  </div>
                  <h3 style={{ margin: '8px 0 4px' }}>{b.booking_ref}</h3>
                  <div style={{ fontSize: 14, color: '#475569' }}>
                    Seat <strong>{b.seat_id}</strong> • Paid INR {b.amount}
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>
                    Booked on {new Date(b.created_at).toLocaleString()}
                  </div>
                </div>
                <div className="cb-ticket-stub">
                  <TicketQrSvg code={b.booking_ref} />
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#475569' }}>SCAN AT ENTRY</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {previewEmail && (
        <div className="cb-modal-backdrop" onClick={() => setPreviewEmail(null)}>
          <div className="cb-modal" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>
                  TO: {previewEmail.to_email} • STATUS: {previewEmail.delivery_status}
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: 16 }}>{previewEmail.subject}</h3>
              </div>
              <button className="cb-btn-outline" onClick={() => setPreviewEmail(null)}>
                Close
              </button>
            </div>
            <div
              style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 10, background: '#f8fafc', maxHeight: '65vh', overflowY: 'auto' }}
              dangerouslySetInnerHTML={{ __html: previewEmail.html_body }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [path, setPath] = useState(() => normalizePath(window.location.pathname));
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('cinebook_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [authModal, setAuthModal] = useState(() =>
    window.location.pathname === '/auth' ? { mode: 'signin', role: 'user' } : null
  );
  const [city, setCity] = useState('All Cities');
  const [search, setSearch] = useState('');
  const [movies, setMovies] = useState([]);
  const [selectedMovieId, setSelectedMovieId] = useState(null);
  const [toast, setToast] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);

  function notify(message, type = 'info') {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }

  function loadMovies() {
    fetch('/api/movies').then((r) => r.json()).then((d) => setMovies(d.movies || [])).catch(() => {});
  }

  const notifUserKey = user?.email || (user?.id ? String(user.id) : '');

  useEffect(() => {
    if (!notifUserKey) {
      setNotifications([]);
      setUnreadCount(0);
      setNotifOpen(false);
      return undefined;
    }

    const encodedId = encodeURIComponent(notifUserKey);
    fetch(`/api/bookings/notifications/${encodedId}`)
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.notifications)) {
          setNotifications(d.notifications);
          setUnreadCount(Number(d.unreadCount || 0));
        }
      })
      .catch(() => {});

    const es = new EventSource(`/api/bookings/notifications/stream/${encodedId}`);
    es.addEventListener('notification', (ev) => {
      try {
        const item = JSON.parse(ev.data);
        setNotifications((prev) => {
          if (prev.some((n) => n.id === item.id)) return prev;
          return [item, ...prev].slice(0, 30);
        });
        setUnreadCount((c) => c + 1);
        notify(`🎟️ ${item.title} — ${item.message}`, 'success');
      } catch {
        // ignore malformed notification frames
      }
    });

    return () => es.close();
  }, [notifUserKey]);

  function markNotificationsRead(notificationId = null) {
    if (!notifUserKey) return;
    fetch(`/api/bookings/notifications/${encodeURIComponent(notifUserKey)}/read`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(notificationId ? { notificationId } : {}),
    })
      .then((r) => r.json())
      .then((d) => {
        setUnreadCount(Number(d.unreadCount || 0));
        setNotifications((prev) =>
          prev.map((n) => (!notificationId || n.id === notificationId ? { ...n, is_read: true } : n))
        );
      })
      .catch(() => {});
  }

  function openNotificationItem(item) {
    if (!item.is_read) markNotificationsRead(item.id);
    setNotifOpen(false);
    navigate('/bookings');
  }

  useEffect(() => {
    loadMovies();
    const token = localStorage.getItem('cinebook_token');
    if (token) {
      fetch('/api/auth/verify', { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => {
          if (!r.ok) {
            localStorage.removeItem('cinebook_token');
            localStorage.removeItem('cinebook_user');
            setUser(null);
          }
        })
        .catch(() => {});
    }

    const onPopState = () => setPath(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigate(nextPath) {
    if (nextPath === '/auth') {
      setAuthModal({ mode: 'signin', role: 'user' });
      return;
    }
    const target = normalizePath(nextPath);
    if (window.location.pathname !== target) window.history.pushState({}, '', target);
    setPath(target);
  }

  function handleAuthSuccess({ user: authedUser, token }) {
    setUser(authedUser);
    localStorage.setItem('cinebook_user', JSON.stringify(authedUser));
    localStorage.setItem('cinebook_token', token);
    if (authedUser?.role === 'admin') {
      navigate('/admin');
    } else if (path === '/admin') {
      navigate('/');
    }
  }

  function handleSignOut() {
    setUser(null);
    localStorage.removeItem('cinebook_user');
    localStorage.removeItem('cinebook_token');
    if (path === '/admin') navigate('/');
    notify('Signed out successfully', 'info');
  }

  function openMovieShows(movie) {
    setSelectedMovieId(movie.id);
    navigate('/shows');
  }

  const navItems = user?.role === 'admin' ? [...USER_NAV_ITEMS, { path: '/admin', label: 'Admin Portal' }] : USER_NAV_ITEMS;

  return (
    <div>
      <header className="cb-header">
        <div className="cb-header-top">
          <a href="/" onClick={(e) => { e.preventDefault(); setSelectedMovieId(null); navigate('/'); }} className="cb-brand">
            <img src={cloudblitzLogo} alt="Cloudblitz" className="cb-institute-logo" />
            <span className="cb-brand-divider" />
            <span>
              cine<span className="cb-brand-badge">book</span>
            </span>
          </a>

          <div className="cb-search-wrap">
            <span className="cb-search-icon">🔍</span>
            <input
              className="cb-search"
              placeholder="Search for Movies, Genres, Languages or Cinemas..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="cb-header-actions">
            <select className="cb-select" value={city} onChange={(e) => setCity(e.target.value)}>
              <option>All Cities</option>
              <option>Mumbai</option>
              <option>Nagpur</option>
            </select>
            {user ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div className="cb-notif-wrap">
                  <button
                    className="cb-notif-btn"
                    title="Booking Notifications"
                    aria-label="Booking Notifications"
                    onClick={() => setNotifOpen((prev) => !prev)}
                  >
                    🔔
                    {unreadCount > 0 && <span className="cb-notif-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
                  </button>
                  {notifOpen && (
                    <div className="cb-notif-popover">
                      <div className="cb-notif-head">
                        <span>Booking Notifications</span>
                        {unreadCount > 0 && (
                          <button className="cb-notif-mark" onClick={() => markNotificationsRead()}>
                            Mark all read
                          </button>
                        )}
                      </div>
                      <div className="cb-notif-list">
                        {notifications.length === 0 ? (
                          <div className="cb-notif-empty">
                            No ticket alerts yet. Book a show to receive instant confirmation notifications!
                          </div>
                        ) : (
                          notifications.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              className={`cb-notif-item ${n.is_read ? '' : 'unread'}`}
                              onClick={() => openNotificationItem(n)}
                            >
                              <div className="cb-notif-title">
                                <span>{n.title}</span>
                                {!n.is_read && <span className="cb-notif-dot" />}
                              </div>
                              <div className="cb-notif-msg">{n.message}</div>
                              <div className="cb-notif-time">
                                {new Date(n.created_at).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#1f2533' }}>
                  Hi, {user.name.split(' ')[0]}
                </span>
                {user.role === 'admin' && (
                  <button
                    className="cb-pill active"
                    style={{ padding: '4px 10px', fontSize: 11 }}
                    onClick={() => navigate('/admin')}
                  >
                    ADMIN
                  </button>
                )}
                <button className="cb-btn-outline" onClick={handleSignOut}>
                  Sign out
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="cb-btn-outline" onClick={() => setAuthModal({ mode: 'signin', role: 'admin' })}>
                  Admin
                </button>
                <button className="cb-btn-outline" onClick={() => setAuthModal({ mode: 'signup', role: 'user' })}>
                  Sign up
                </button>
                <button className="cb-signin-btn" onClick={() => setAuthModal({ mode: 'signin', role: 'user' })}>
                  Sign in
                </button>
              </div>
            )}
          </div>
        </div>

        <nav className="cb-subnav">
          <div className="cb-subnav-inner">
            <div className="cb-nav-links">
              {navItems.map((item) => (
                <a
                  key={item.path}
                  href={item.path}
                  onClick={(e) => {
                    e.preventDefault();
                    if (item.path === '/shows') setSelectedMovieId(null);
                    navigate(item.path);
                  }}
                  className={`cb-nav-link ${path === item.path ? 'active' : ''}`}
                >
                  {item.label}
                </a>
              ))}
            </div>
          </div>
        </nav>
      </header>

      {(path === '/' || path === '/auth') && (
        <HomeExploreView movies={movies} search={search} onSelectMovie={openMovieShows} onNavigate={navigate} />
      )}
      {path === '/movies' && <MoviesView movies={movies} search={search} onSelectMovie={openMovieShows} />}
      {path === '/shows' && (
        <ShowsBookingView
          user={user}
          movies={movies}
          city={city}
          selectedMovieId={selectedMovieId}
          search={search}
          notify={notify}
          onNavigate={navigate}
          onRequireAuth={() => setAuthModal({ mode: 'signin', role: 'user' })}
        />
      )}
      {path === '/theatres' && <TheatresView city={city} onNavigate={navigate} />}
      {path === '/bookings' && <BookingsView user={user} onRequireAuth={() => setAuthModal({ mode: 'signin', role: 'user' })} />}
      {path === '/admin' && (
        <AdminDashboardView
          user={user}
          movies={movies}
          onRefreshMovies={loadMovies}
          notify={notify}
          onRequireAdminAuth={() => setAuthModal({ mode: 'signin', role: 'admin' })}
          onNavigate={navigate}
        />
      )}

      <footer className="cb-footer">
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <img src={cloudblitzLogo} alt="Cloudblitz Institute" className="cb-institute-logo cb-institute-logo-sm" />
          <span>
            <strong>CineBook</strong> • Powered by <strong>Cloudblitz Institute</strong>
          </span>
        </div>
      </footer>

      {authModal && (
        <AuthGlassModal
          initialMode={authModal.mode}
          initialRole={authModal.role}
          onClose={() => setAuthModal(null)}
          onSuccess={handleAuthSuccess}
          notify={notify}
        />
      )}

      {toast && (
        <div
          className="cb-toast"
          style={{
            background: toast.type === 'error' ? '#dc2626' : toast.type === 'success' ? '#16a34a' : '#0f172a',
          }}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
