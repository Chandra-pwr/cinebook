import React, { useEffect, useState } from 'react';

export default function App() {
  const [shows, setShows] = useState([]);
  const [selectedShow, setSelectedShow] = useState(null);
  const [seats, setSeats] = useState([]);
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [userId, setUserId] = useState('user-demo-1');
  const [status, setStatus] = useState('Select a show to begin');
  const [booking, setBooking] = useState(null);

  useEffect(() => {
    fetch('/api/shows')
      .then((r) => r.json())
      .then((data) => {
        setShows(data.shows || []);
        if (data.shows?.[0]) selectShow(data.shows[0]);
      })
      .catch(() => setStatus('Unable to reach API Gateway'));
  }, []);

  function selectShow(show) {
    setSelectedShow(show);
    setSelectedSeat(null);
    setBooking(null);
    fetch(`/api/shows/${show.id}/seats`)
      .then((r) => r.json())
      .then((data) => setSeats(data.seats || []))
      .catch(() => setStatus('Failed to load seats'));
  }

  async function lockSeat(seatId) {
    if (!selectedShow) return;
    setStatus(`Locking seat ${seatId} (5-min Redis TTL)...`);
    const res = await fetch('/api/seats/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ showId: selectedShow.id, seatId, userId }),
    });
    const data = await res.json();
    if (res.ok) {
      setSelectedSeat(seatId);
      setStatus(`Seat ${seatId} locked for 5 minutes! Click Confirm & Pay.`);
    } else {
      setStatus(data.error || 'Could not lock seat');
    }
  }

  async function confirmBooking() {
    if (!selectedShow || !selectedSeat) return;
    setStatus('Processing payment and confirming booking...');
    const res = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        showId: selectedShow.id,
        seatId: selectedSeat,
        userId,
        amount: selectedShow.price,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setBooking(data.booking);
      setStatus(`Booking confirmed! Ref: ${data.booking.booking_ref}`);
      selectShow(selectedShow);
    } else {
      setStatus(data.error || 'Booking failed');
    }
  }

  return (
    <main style={{ maxWidth: 880, margin: '0 auto', padding: '2rem 1rem' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h1 style={{ margin: 0, color: '#f43f5e' }}>CineBook</h1>
        <label style={{ fontSize: 14 }}>
          User ID:{' '}
          <input
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            style={{ padding: '4px 8px', borderRadius: 4, border: '1px solid #334155', background: '#1e293b', color: '#fff' }}
          />
        </label>
      </header>

      <section style={{ marginBottom: '1.5rem' }}>
        <h2>Now Showing</h2>
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          {shows.map((show) => (
            <button
              key={show.id}
              onClick={() => selectShow(show)}
              style={{
                textAlign: 'left',
                padding: 12,
                borderRadius: 8,
                cursor: 'pointer',
                border: selectedShow?.id === show.id ? '2px solid #f43f5e' : '1px solid #334155',
                background: '#1e293b',
                color: '#f8fafc',
              }}
            >
              <strong>{show.movie_title}</strong>
              <div style={{ fontSize: 13, color: '#94a3b8' }}>
                {show.theatre_name} • {show.screen_name}
              </div>
              <div style={{ marginTop: 6, color: '#38bdf8' }}>INR {show.price}</div>
            </button>
          ))}
        </div>
      </section>

      {selectedShow && (
        <section style={{ marginBottom: '1.5rem' }}>
          <h3>Select Seat — {selectedShow.movie_title}</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
            {seats.map((s) => (
              <button
                key={s.seatId}
                disabled={s.status === 'BOOKED'}
                onClick={() => lockSeat(s.seatId)}
                style={{
                  width: 56,
                  padding: '8px 0',
                  borderRadius: 6,
                  border: '1px solid #475569',
                  cursor: s.status === 'BOOKED' ? 'not-allowed' : 'pointer',
                  background:
                    s.status === 'BOOKED' ? '#334155' : selectedSeat === s.seatId ? '#16a34a' : '#1e293b',
                  color: '#fff',
                }}
              >
                {s.seatId}
              </button>
            ))}
          </div>
          {selectedSeat && (
            <button
              onClick={confirmBooking}
              style={{
                padding: '10px 20px',
                borderRadius: 8,
                border: 'none',
                background: '#f43f5e',
                color: '#fff',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Confirm &amp; Pay (INR {selectedShow.price})
            </button>
          )}
        </section>
      )}

      <div style={{ padding: 12, borderRadius: 8, background: '#1e293b', border: '1px solid #334155' }}>
        <strong>Status:</strong> {status}
        {booking && (
          <pre style={{ marginTop: 8, fontSize: 12, color: '#86efac' }}>
            {JSON.stringify(booking, null, 2)}
          </pre>
        )}
      </div>
    </main>
  );
}
