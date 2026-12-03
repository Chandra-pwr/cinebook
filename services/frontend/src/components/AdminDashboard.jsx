import React, { useEffect, useMemo, useState } from 'react';
import cloudblitzLogo from '../assets/cloudblitz-logo.jpg';

const CHART_COLORS = ['#f84464', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'];

function RevenueAreaChart({ bookings, shows }) {
  // Build series across recent bookings or seeded shows baseline
  const points = useMemo(() => {
    if (bookings.length >= 2) {
      const chronological = [...bookings].reverse().slice(-8);
      let running = 0;
      return chronological.map((b, idx) => {
        running += Number(b.amount || 0);
        return { label: b.seat_id || `#${idx + 1}`, value: running, single: Number(b.amount || 0) };
      });
    }
    return (shows.slice(0, 6).length ? shows.slice(0, 6) : [{ price: 300 }, { price: 450 }]).map((s, i) => ({
      label: `Show ${i + 1}`,
      value: Number(s.price || 300) * (i + 1),
      single: Number(s.price || 300),
    }));
  }, [bookings, shows]);

  const maxVal = Math.max(...points.map((p) => p.value), 100);
  const w = 480;
  const h = 175;
  const padX = 28;
  const padY = 20;
  const stepX = points.length > 1 ? (w - padX * 2) / (points.length - 1) : 0;

  const coords = points.map((p, i) => {
    const x = padX + i * stepX;
    const y = h - padY - ((p.value / maxVal) * (h - padY * 2));
    return { x, y, ...p };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x} ${h - padY} L ${coords[0].x} ${h - padY} Z`
      : '';

  return (
    <div className="cb-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>CUMULATIVE BOX OFFICE TREND</div>
          <h3 style={{ margin: '2px 0 0', fontSize: 16 }}>
            {bookings.length >= 2 ? 'Live Revenue Trajectory' : 'Projected Show Capacity Curve'}
          </h3>
        </div>
        <span style={{ fontSize: 11, background: '#dcfce7', color: '#166534', padding: '3px 9px', borderRadius: 999, fontWeight: 700 }}>
          {bookings.length} Tickets
        </span>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
        <defs>
          <linearGradient id="cbAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f84464" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#f84464" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((f) => {
          const gy = h - padY - f * (h - padY * 2);
          return <line key={f} x1={padX} y1={gy} x2={w - padX} y2={gy} stroke="#f1f5f9" strokeWidth="1" />;
        })}
        {areaPath && <path d={areaPath} fill="url(#cbAreaGrad)" />}
        {linePath && <path d={linePath} fill="none" stroke="#f84464" strokeWidth="3" strokeLinecap="round" />}
        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r="4.5" fill="#ffffff" stroke="#f84464" strokeWidth="2.5" />
            <text x={c.x} y={h - 4} textAnchor="middle" fontSize="10" fill="#64748b">
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function CinemaShareDonut({ bookings, theatres }) {
  const breakdown = useMemo(() => {
    const counts = new Map();
    if (bookings.length > 0) {
      bookings.forEach((b) => {
        const key = b.theatre_name || 'Multiplex';
        counts.set(key, (counts.get(key) || 0) + Number(b.amount || 0));
      });
    } else {
      theatres.forEach((t) => counts.set(t.name, t.total_screens || 4));
    }
    const items = Array.from(counts.entries()).map(([name, val], i) => ({
      name,
      val,
      color: CHART_COLORS[i % CHART_COLORS.length],
    }));
    const total = items.reduce((s, it) => s + it.val, 0) || 1;
    return { items, total };
  }, [bookings, theatres]);

  const radius = 48;
  const circ = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="cb-card">
      <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>
        {bookings.length > 0 ? 'REVENUE BY CINEMA' : 'SCREEN CAPACITY SHARE'}
      </div>
      <h3 style={{ margin: '2px 0 14px', fontSize: 16 }}>Multiplex Distribution</h3>

      <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
        <svg width="128" height="128" viewBox="0 0 128 128">
          <circle cx="64" cy="64" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="18" />
          {breakdown.items.map((item) => {
            const len = (item.val / breakdown.total) * circ;
            const dashOffset = -offset;
            offset += len;
            return (
              <circle
                key={item.name}
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth="18"
                strokeDasharray={`${len} ${circ - len}`}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 64 64)"
              />
            );
          })}
          <text x="64" y="62" textAnchor="middle" fontSize="14" fontWeight="800" fill="#1f2533">
            {breakdown.items.length}
          </text>
          <text x="64" y="76" textAnchor="middle" fontSize="10" fill="#64748b">
            Cinemas
          </text>
        </svg>

        <div style={{ flex: 1, minWidth: 150, display: 'grid', gap: 8 }}>
          {breakdown.items.map((item) => {
            const pct = Math.round((item.val / breakdown.total) * 100);
            return (
              <div key={item.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 9, height: 9, borderRadius: 3, background: item.color, display: 'inline-block' }} />
                  <span style={{ fontWeight: 600 }}>{item.name}</span>
                </span>
                <strong style={{ color: '#475569' }}>{pct}%</strong>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function AdminDashboardView({ user, movies, onRefreshMovies, notify, onRequireAdminAuth, onNavigate }) {
  const [tab, setTab] = useState('overview');
  const [theatres, setTheatres] = useState([]);
  const [shows, setShows] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [users, setUsers] = useState([]);
  const [events, setEvents] = useState([]);
  const [emails, setEmails] = useState([]);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [health, setHealth] = useState(null);
  const [metricsData, setMetricsData] = useState(null);
  const [healthLatencyMs, setHealthLatencyMs] = useState(0);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [bookingSearch, setBookingSearch] = useState('');

  const [movieForm, setMovieForm] = useState({ title: '', genre: 'Action / Drama', language: 'Hindi', duration_mins: '145', rating: 'UA' });
  const [theatreForm, setTheatreForm] = useState({ name: '', city: 'Mumbai', total_screens: '5' });
  const [showForm, setShowForm] = useState({ movie_id: '1', theatre_id: '1', screen_name: 'IMAX-1', show_time: '', price: '350' });

  async function loadAdminData() {
    const start = performance.now();
    await Promise.all([
      fetch('/api/theatres').then((r) => r.json()).then((d) => setTheatres(d.theatres || [])).catch(() => {}),
      fetch('/api/shows').then((r) => r.json()).then((d) => setShows(d.shows || [])).catch(() => {}),
      fetch('/api/bookings').then((r) => r.json()).then((d) => setBookings(d.bookings || [])).catch(() => {}),
      fetch('/api/bookings/events').then((r) => r.json()).then((d) => setEvents(d.events || [])).catch(() => {}),
      fetch('/api/bookings/emails')
        .then((r) => r.json())
        .then((d) => {
          setEmails(d.emails || []);
          setSmtpConfigured(Boolean(d.smtpConfigured));
        })
        .catch(() => {}),
      fetch('/api/users').then((r) => r.json()).then((d) => setUsers(d.users || [])).catch(() => {}),
      fetch('/api/services/health')
        .then((r) => r.json())
        .then((d) => {
          setHealth(d);
          setHealthLatencyMs(Math.round(performance.now() - start));
        })
        .catch(() => {}),
      fetch('/api/services/metrics')
        .then((r) => r.json())
        .then((d) => setMetricsData(d))
        .catch(() => {}),
    ]);
  }

  useEffect(() => {
    if (user?.role !== 'admin') return;
    loadAdminData();
    if (!autoRefresh) return;
    const id = setInterval(loadAdminData, 10000);
    return () => clearInterval(id);
  }, [user, autoRefresh]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="cb-container">
        <div className="cb-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <h2 style={{ marginTop: 0 }}>Admin Portal Access Required</h2>
          <p style={{ color: '#64748b', fontSize: 14 }}>
            Sign in with an Admin account to view live graphs, box-office trackers, shows, users, and service health.
          </p>
          <button className="cb-btn" onClick={onRequireAdminAuth}>
            Open Admin Login
          </button>
        </div>
      </div>
    );
  }

  const totalRevenue = bookings.reduce((sum, b) => sum + Number(b.amount || 0), 0);
  const avgTicket = bookings.length ? Math.round(totalRevenue / bookings.length) : 0;
  const totalCapacity = Math.max(shows.length * 28, 1);
  const occupancyPct = Math.min(100, Math.round((bookings.length / totalCapacity) * 100));

  const servicesList = health?.services ? Object.entries(health.services) : [];
  const healthyServices = servicesList.filter(([, info]) => info.status === 'ok').length;

  const movieStats = movies.map((m) => {
    const mBookings = bookings.filter((b) => b.movie_title === m.title);
    const rev = mBookings.reduce((s, b) => s + Number(b.amount || 0), 0);
    return { ...m, tickets: mBookings.length, revenue: rev };
  });
  const maxMovieRev = Math.max(...movieStats.map((m) => m.revenue), 1);

  const filteredBookings = bookings.filter((b) => {
    const q = bookingSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (b.booking_ref || '').toLowerCase().includes(q) ||
      (b.movie_title || '').toLowerCase().includes(q) ||
      (b.user_id || '').toLowerCase().includes(q) ||
      (b.seat_id || '').toLowerCase().includes(q)
    );
  });

  function exportBookingsCsv() {
    const header = 'booking_ref,movie_title,theatre_name,seat_id,user_id,amount,status,created_at\n';
    const rows = filteredBookings
      .map((b) =>
        [b.booking_ref, b.movie_title || '', b.theatre_name || '', b.seat_id, b.user_id, b.amount, b.status, b.created_at]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cinebook-bookings-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Exported bookings CSV', 'success');
  }

  async function addMovie(e) {
    e.preventDefault();
    const res = await fetch('/api/movies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...movieForm, duration_mins: Number(movieForm.duration_mins) }),
    });
    const data = await res.json();
    if (res.ok) {
      notify(`Movie "${data.movie.title}" published`, 'success');
      setMovieForm({ title: '', genre: 'Action / Drama', language: 'Hindi', duration_mins: '145', rating: 'UA' });
      onRefreshMovies();
    } else {
      notify(data.error || 'Failed to add movie', 'error');
    }
  }

  async function addTheatre(e) {
    e.preventDefault();
    const res = await fetch('/api/theatres', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...theatreForm, total_screens: Number(theatreForm.total_screens) }),
    });
    const data = await res.json();
    if (res.ok) {
      notify(`Cinema "${data.theatre.name}" added`, 'success');
      setTheatreForm({ name: '', city: 'Mumbai', total_screens: '5' });
      loadAdminData();
    } else {
      notify(data.error || 'Failed to add cinema', 'error');
    }
  }

  async function addShow(e) {
    e.preventDefault();
    const isoTime = showForm.show_time ? new Date(showForm.show_time).toISOString() : new Date(Date.now() + 3600000 * 4).toISOString();
    const res = await fetch('/api/shows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        movie_id: Number(showForm.movie_id),
        theatre_id: Number(showForm.theatre_id),
        screen_name: showForm.screen_name,
        show_time: isoTime,
        price: Number(showForm.price),
      }),
    });
    if (res.ok) {
      notify('New showtime scheduled!', 'success');
      setShowForm({ ...showForm, screen_name: 'IMAX-1', price: '350' });
      loadAdminData();
    } else {
      notify('Failed to create showtime', 'error');
    }
  }

  return (
    <div className="cb-admin-shell">
      <aside className="cb-admin-sidebar">
        <div style={{ padding: '4px 6px 14px', borderBottom: '1px solid rgba(255,255,255,0.1)', marginBottom: 12 }}>
          <img
            src={cloudblitzLogo}
            alt="Cloudblitz Institute"
            className="cb-institute-logo"
            style={{ marginBottom: 12, height: 68 }}
          />
          <div style={{ fontSize: 10, letterSpacing: 1.5, color: '#fda4af', fontWeight: 800 }}>ADMIN CONSOLE</div>
          <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>{user.name}</div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>{user.email}</div>
        </div>

        {[
          { id: 'overview', icon: '📊', label: 'Analytics & Trackers' },
          { id: 'bookings', icon: '🎟️', label: 'Bookings Ledger' },
          { id: 'movies', icon: '🎬', label: 'Movies Catalog' },
          { id: 'cinemas', icon: '🏛️', label: 'Cinemas & Shows' },
          { id: 'system', icon: '🩺', label: 'Users & Health' },
        ].map((item) => (
          <button
            key={item.id}
            className={`cb-admin-side-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            <span>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.1)', display: 'grid', gap: 8 }}>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', color: '#cbd5e1' }}>
            <input type="checkbox" checked={autoRefresh} onChange={(e) => setAutoRefresh(e.target.checked)} />
            Live 10s Refresh
          </label>
          <button className="cb-btn-outline" style={{ width: '100%' }} onClick={() => onNavigate('/')}>
            View Storefront
          </button>
        </div>
      </aside>

      <div>
        <div className="cb-section-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 className="cb-section-title">Executive Operations Dashboard</h2>
            <div style={{ fontSize: 12, color: '#64748b' }}>
              Real-time box office, seat occupancy, and service telemetry
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="cb-btn-outline" onClick={loadAdminData}>
              ↻ Refresh Data
            </button>
            <button className="cb-btn" onClick={exportBookingsCsv}>
              ⬇ Export CSV
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="cb-admin-stats">
          <div className="cb-stat-card">
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>BOX OFFICE REVENUE</div>
            <div className="cb-stat-val" style={{ color: '#16a34a' }}>INR {totalRevenue.toFixed(0)}</div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Avg Ticket: INR {avgTicket}</div>
          </div>
          <div className="cb-stat-card">
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>TICKETS CONFIRMED</div>
            <div className="cb-stat-val">{bookings.length}</div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Occupancy: {occupancyPct}% ({totalCapacity} seats)</div>
          </div>
          <div className="cb-stat-card">
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>ACTIVE SCHEDULE</div>
            <div className="cb-stat-val">{shows.length} Shows</div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{movies.length} Movies • {theatres.length} Cinemas</div>
          </div>
          <div className="cb-stat-card">
            <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>PLATFORM HEALTH</div>
            <div className="cb-stat-val" style={{ color: healthyServices === 8 ? '#16a34a' : '#f59e0b' }}>
              {healthyServices}/{servicesList.length || 8} UP
            </div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Gateway Sync: {healthLatencyMs} ms</div>
          </div>
        </div>

        {tab === 'overview' && (
          <>
            <div className="cb-charts-grid">
              <RevenueAreaChart bookings={bookings} shows={shows} />
              <CinemaShareDonut bookings={bookings} theatres={theatres} />
            </div>

            <div className="cb-charts-grid">
              {/* Movie Revenue & Ticket Tracker */}
              <div className="cb-card">
                <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>MOVIE PERFORMANCE TRACKER</div>
                <h3 style={{ margin: '2px 0 14px', fontSize: 16 }}>Revenue &amp; Tickets by Film</h3>
                <div style={{ display: 'grid', gap: 12 }}>
                  {movieStats.map((m) => {
                    const pct = bookings.length > 0 ? Math.round((m.revenue / maxMovieRev) * 100) : 0;
                    return (
                      <div key={m.id}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                          <strong>{m.title}</strong>
                          <span style={{ color: '#475569' }}>
                            {m.tickets} tickets • <strong>INR {m.revenue}</strong>
                          </span>
                        </div>
                        <div className="cb-bar-track">
                          <div className="cb-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Live Show Occupancy Tracker */}
              <div className="cb-card">
                <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>LIVE SHOW TRACKER</div>
                <h3 style={{ margin: '2px 0 14px', fontSize: 16 }}>Seat Fill Rate (Top Shows)</h3>
                <div style={{ display: 'grid', gap: 12 }}>
                  {shows.slice(0, 5).map((s) => {
                    const sold = bookings.filter((b) => b.show_id === s.id).length;
                    const fillPct = Math.round((sold / 28) * 100);
                    return (
                      <div key={s.id}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                          <span>
                            <strong>{s.movie_title}</strong> ({s.screen_name})
                          </span>
                          <span style={{ color: '#16a34a', fontWeight: 700 }}>{sold}/28 ({fillPct}%)</span>
                        </div>
                        <div className="cb-bar-track">
                          <div className="cb-bar-fill" style={{ width: `${fillPct}%`, background: 'linear-gradient(90deg, #10b981, #34d399)' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'overview' && (
          <div className="cb-charts-grid" style={{ marginTop: 16 }}>
            <div className="cb-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>EVENT-DRIVEN STREAM (RABBITMQ)</div>
                  <h3 style={{ margin: '2px 0 0', fontSize: 16 }}>Recent Consumed <code>booking.confirmed</code> Events</h3>
                </div>
                <span style={{ fontSize: 11, background: '#e0f2fe', color: '#0369a1', padding: '3px 9px', borderRadius: 999, fontWeight: 700 }}>
                  {events.length} Processed
                </span>
              </div>
              {events.length === 0 ? (
                <div style={{ fontSize: 13, color: '#64748b' }}>No new events consumed in this session yet — confirm a ticket to see live RabbitMQ dispatch!</div>
              ) : (
                <div style={{ display: 'grid', gap: 8 }}>
                  {events.slice(0, 6).map((ev, i) => (
                    <div
                      key={`${ev.bookingRef}-${i}`}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '8px 12px',
                        borderRadius: 8,
                        background: '#f8fafc',
                        fontSize: 12,
                      }}
                    >
                      <span>
                        <strong style={{ color: '#16a34a' }}>● {ev.event}</strong> • <strong>{ev.bookingRef}</strong> • Show #{ev.showId} Seat <strong>{ev.seatId}</strong> ({ev.userId})
                      </span>
                      <span style={{ color: '#64748b' }}>{new Date(ev.consumedAt || ev.timestamp).toLocaleTimeString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="cb-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>E-TICKET EMAIL DISPATCH</div>
                  <h3 style={{ margin: '2px 0 0', fontSize: 16 }}>Email Notification Outbox</h3>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    background: smtpConfigured ? '#dcfce7' : '#fef3c7',
                    color: smtpConfigured ? '#166534' : '#92400e',
                    padding: '3px 9px',
                    borderRadius: 999,
                    fontWeight: 700,
                  }}
                >
                  {smtpConfigured ? 'SMTP Live' : 'Preview Outbox'}
                </span>
              </div>
              {emails.length === 0 ? (
                <div style={{ fontSize: 13, color: '#64748b' }}>
                  No ticket emails dispatched yet. Book a ticket to trigger an automated confirmation email!
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 8 }}>
                  {emails.slice(0, 6).map((em) => (
                    <div
                      key={em.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 12px',
                        borderRadius: 8,
                        background: '#f8fafc',
                        fontSize: 12,
                      }}
                    >
                      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <strong>{em.to_email}</strong> • {em.booking_ref}
                      </span>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: 999,
                          background: em.delivery_status === 'SENT' ? '#dcfce7' : em.delivery_status === 'FAILED' ? '#fee2e2' : '#e0f2fe',
                          color: em.delivery_status === 'SENT' ? '#166534' : em.delivery_status === 'FAILED' ? '#b91c1c' : '#0369a1',
                          flexShrink: 0,
                        }}
                      >
                        {em.delivery_status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'bookings' && (
          <div>
            <div style={{ marginBottom: 12 }}>
              <input
                className="cb-input"
                style={{ maxWidth: 360 }}
                placeholder="Filter by ref, movie, seat, or customer email..."
                value={bookingSearch}
                onChange={(e) => setBookingSearch(e.target.value)}
              />
            </div>
            <div className="cb-table-wrap">
              <table className="cb-table">
                <thead>
                  <tr>
                    <th>Booking Ref</th>
                    <th>Movie</th>
                    <th>Cinema</th>
                    <th>Seat</th>
                    <th>Customer</th>
                    <th>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBookings.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', color: '#64748b' }}>No matching bookings found.</td>
                    </tr>
                  ) : (
                    filteredBookings.map((b) => (
                      <tr key={b.id}>
                        <td><strong>{b.booking_ref}</strong></td>
                        <td>{b.movie_title || `Show #${b.show_id}`}</td>
                        <td>{b.theatre_name || '—'}</td>
                        <td><strong>{b.seat_id}</strong></td>
                        <td>{b.user_id}</td>
                        <td>INR {b.amount}</td>
                        <td><span style={{ color: '#16a34a', fontWeight: 700 }}>{b.status}</span></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'movies' && (
          <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))' }}>
            <form onSubmit={addMovie} className="cb-card" style={{ display: 'grid', gap: 10, height: 'fit-content' }}>
              <h3 style={{ margin: 0 }}>Publish New Movie</h3>
              <input className="cb-input" placeholder="Movie Title" value={movieForm.title} onChange={(e) => setMovieForm({ ...movieForm, title: e.target.value })} required />
              <input className="cb-input" placeholder="Genre" value={movieForm.genre} onChange={(e) => setMovieForm({ ...movieForm, genre: e.target.value })} required />
              <input className="cb-input" placeholder="Language" value={movieForm.language} onChange={(e) => setMovieForm({ ...movieForm, language: e.target.value })} required />
              <input className="cb-input" type="number" placeholder="Duration (mins)" value={movieForm.duration_mins} onChange={(e) => setMovieForm({ ...movieForm, duration_mins: e.target.value })} required />
              <input className="cb-input" placeholder="Rating (U / UA / A)" value={movieForm.rating} onChange={(e) => setMovieForm({ ...movieForm, rating: e.target.value })} required />
              <button type="submit" className="cb-btn">Publish Movie</button>
            </form>

            <div className="cb-table-wrap">
              <table className="cb-table">
                <thead>
                  <tr><th>ID</th><th>Title</th><th>Language</th><th>Duration</th><th>Sold</th></tr>
                </thead>
                <tbody>
                  {movieStats.map((m) => (
                    <tr key={m.id}>
                      <td>#{m.id}</td>
                      <td><strong>{m.title}</strong></td>
                      <td>{m.language}</td>
                      <td>{m.duration_mins}m</td>
                      <td>{m.tickets}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'cinemas' && (
          <div style={{ display: 'grid', gap: 18, gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))' }}>
            <form onSubmit={addTheatre} className="cb-card" style={{ display: 'grid', gap: 10, height: 'fit-content' }}>
              <h3 style={{ margin: 0 }}>Add Partner Cinema</h3>
              <input className="cb-input" placeholder="Cinema Name" value={theatreForm.name} onChange={(e) => setTheatreForm({ ...theatreForm, name: e.target.value })} required />
              <input className="cb-input" placeholder="City" value={theatreForm.city} onChange={(e) => setTheatreForm({ ...theatreForm, city: e.target.value })} required />
              <input className="cb-input" type="number" placeholder="Total Screens" value={theatreForm.total_screens} onChange={(e) => setTheatreForm({ ...theatreForm, total_screens: e.target.value })} required />
              <button type="submit" className="cb-btn">Add Cinema</button>
            </form>

            <form onSubmit={addShow} className="cb-card" style={{ display: 'grid', gap: 10, height: 'fit-content' }}>
              <h3 style={{ margin: 0 }}>Schedule New Showtime</h3>
              <select className="cb-input" value={showForm.movie_id} onChange={(e) => setShowForm({ ...showForm, movie_id: e.target.value })}>
                {movies.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
              </select>
              <select className="cb-input" value={showForm.theatre_id} onChange={(e) => setShowForm({ ...showForm, theatre_id: e.target.value })}>
                {theatres.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.city})</option>)}
              </select>
              <input className="cb-input" placeholder="Screen (e.g. IMAX-1)" value={showForm.screen_name} onChange={(e) => setShowForm({ ...showForm, screen_name: e.target.value })} required />
              <input className="cb-input" type="datetime-local" value={showForm.show_time} onChange={(e) => setShowForm({ ...showForm, show_time: e.target.value })} />
              <input className="cb-input" type="number" placeholder="Base Price (INR)" value={showForm.price} onChange={(e) => setShowForm({ ...showForm, price: e.target.value })} required />
              <button type="submit" className="cb-btn">Create Showtime</button>
            </form>
          </div>
        )}

        {tab === 'system' && (
          <div style={{ display: 'grid', gap: 18 }}>
            <div className="cb-table-wrap">
              <table className="cb-table">
                <thead>
                  <tr><th>ID</th><th>Name</th><th>Email</th><th>Role</th></tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>#{u.id}</td>
                      <td><strong>{u.name}</strong></td>
                      <td>{u.email}</td>
                      <td>
                        <span
                          style={{
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                            background: u.role === 'admin' ? '#fee2e2' : '#e0f2fe',
                            color: u.role === 'admin' ? '#be123c' : '#0369a1',
                          }}
                        >
                          {(u.role || 'user').toUpperCase()}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="cb-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>LIVE PROMETHEUS TELEMETRY (/metrics)</div>
                  <h3 style={{ margin: '2px 0 0', fontSize: 16 }}>Microservice RED &amp; Business Counters</h3>
                </div>
                {metricsData?.businessTotals && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11.5, fontWeight: 700 }}>
                    <span style={{ background: '#dcfce7', color: '#166534', padding: '4px 10px', borderRadius: 999 }}>
                      Locks OK: {metricsData.businessTotals.seatLocksSuccess} (409 Conflicts: {metricsData.businessTotals.seatLocksConflict})
                    </span>
                    <span style={{ background: '#e0f2fe', color: '#0369a1', padding: '4px 10px', borderRadius: 999 }}>
                      Bookings: {metricsData.businessTotals.bookingsConfirmed} OK / {metricsData.businessTotals.bookingsFailed} Failed
                    </span>
                    <span style={{ background: '#f3e8ff', color: '#6b21a8', padding: '4px 10px', borderRadius: 999 }}>
                      Payments: {metricsData.businessTotals.paymentsSuccess} OK
                    </span>
                  </div>
                )}
              </div>

              <div className="cb-table-wrap">
                <table className="cb-table">
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>Status</th>
                      <th>HTTP Requests</th>
                      <th>5xx Errors</th>
                      <th>Avg Latency</th>
                      <th>Memory (RSS)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metricsData?.services ? (
                      Object.entries(metricsData.services).map(([svc, m]) => (
                        <tr key={svc}>
                          <td><strong>{svc}</strong></td>
                          <td>
                            <span style={{ color: m.status === 'ok' ? '#16a34a' : '#dc2626', fontWeight: 700 }}>
                              {(m.status || 'unknown').toUpperCase()}
                            </span>
                          </td>
                          <td>{m.totalRequests ?? '—'}</td>
                          <td style={{ color: (m.errors5xx || 0) > 0 ? '#dc2626' : '#16a34a', fontWeight: 700 }}>{m.errors5xx ?? 0}</td>
                          <td>{m.avgLatencyMs != null ? `${m.avgLatencyMs} ms` : '—'}</td>
                          <td>{m.memoryMb != null ? `${m.memoryMb} MB` : '—'}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} style={{ textAlign: 'center', color: '#64748b' }}>Loading live Prometheus /metrics...</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
              {servicesList.map(([name, info]) => (
                <div key={name} className="cb-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{name}</strong>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: info.status === 'ok' ? '#dcfce7' : '#fee2e2',
                        color: info.status === 'ok' ? '#166534' : '#991b1b',
                      }}
                    >
                      {info.status.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 6 }}>
                    HTTP {info.code || '—'} • /health &amp; /metrics active
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
