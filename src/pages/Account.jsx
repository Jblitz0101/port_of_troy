import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import useAuth from '../hooks/useAuth';
import { money } from '../utils/format';

const STATUS = {
  pending: 'In afwachting',
  confirmed: 'Bevestigd',
  checked_in: 'Ingecheckt',
  completed: 'Afgerond',
  cancelled: 'Geannuleerd',
};

export default function Account() {
  const { user, ready, login, register, logout, myBookings } = useAuth();

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [regForm, setRegForm] = useState({ full_name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [bookings, setBookings] = useState([]);
  const [loadingBookings, setLoadingBookings] = useState(false);

  useEffect(() => {
    if (!user) {
      setBookings([]);
      return;
    }

    setLoadingBookings(true);

    myBookings()
      .then(setBookings)
      .catch((e) => setError(e.message))
      .finally(() => setLoadingBookings(false));
  }, [user]);

  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError('');

    try {
      await action();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <p role="status">Laden…</p>;

  if (user) {
    return (
      <>
        <h1>Mijn account</h1>

        <section className="panel">
          <h2>Welkom, {user.full_name}</h2>
          <p className="muted">{user.email}</p>
          <button className="button" disabled={busy} onClick={() => run(logout)}>
            Uitloggen
          </button>
        </section>

        {error && <p className="notice" role="alert">{error}</p>}

        <section className="panel">
          <h2>Mijn reserveringen</h2>

          {loadingBookings && <p role="status">Boekingen laden…</p>}

          {!loadingBookings && bookings.length === 0 && (
            <>
              <p>Je hebt nog geen reserveringen op dit account.</p>
              <Link className="button" to="/parken">Ontdek de parken</Link>
            </>
          )}

          {bookings.map((b) => (
            <article className="panel" key={b.booking_reference}>
              <p className="muted">{b.booking_reference}</p>
              <h3>{b.park_name} · {b.accommodation_name}</h3>
              <p>{b.arrival_date} → {b.departure_date}</p>
              <p>
                {b.adults} volw. · {b.children} kind. · {b.infants} baby’s
                {b.pets > 0 && ` · ${b.pets} huisdier(en)`}
              </p>
              <p>
                <strong>{STATUS[b.status] || b.status}</strong> ·{' '}
                {money(b.total_amount)}
              </p>
            </article>
          ))}
        </section>
      </>
    );
  }

  return (
    <>
      <h1>Mijn account</h1>

      {error && <p className="notice" role="alert">{error}</p>}

      <div className="grid two">
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => login(loginForm.email, loginForm.password));
          }}
        >
          <h2>Inloggen</h2>

          <label>
            E-mail
            <input
              required
              type="email"
              autoComplete="email"
              value={loginForm.email}
              onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
            />
          </label>

          <label>
            Wachtwoord
            <input
              required
              type="password"
              autoComplete="current-password"
              value={loginForm.password}
              onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
            />
          </label>

          <button className="button" disabled={busy}>Inloggen</button>
        </form>

        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => register(regForm.full_name, regForm.email, regForm.password));
          }}
        >
          <h2>Account maken</h2>

          <label>
            Naam
            <input
              required
              maxLength={150}
              autoComplete="name"
              value={regForm.full_name}
              onChange={(e) => setRegForm({ ...regForm, full_name: e.target.value })}
            />
          </label>

          <label>
            E-mail
            <input
              required
              type="email"
              autoComplete="email"
              value={regForm.email}
              onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
            />
          </label>

          <label>
            Wachtwoord (minimaal 10 tekens)
            <input
              required
              type="password"
              minLength={10}
              autoComplete="new-password"
              value={regForm.password}
              onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
            />
          </label>

          <button className="button" disabled={busy}>Account maken</button>
        </form>
      </div>
    </>
  );
}