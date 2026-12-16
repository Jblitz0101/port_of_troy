import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import useAuth from '../hooks/useAuth';
import { money } from '../utils/format';
import MyServiceBookings from '../components/MyServiceBookings';

const STATUS = {
  pending: 'In afwachting',
  confirmed: 'Bevestigd',
  checked_in: 'Ingecheckt',
  completed: 'Afgerond',
  cancelled: 'Geannuleerd',
  expired: 'Verlopen',
};

const FREE_CANCEL_DAYS = 14;
const CHECKIN_OPEN_DAYS = 7;

function daysUntil(dateText) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((new Date(`${dateText}T00:00:00`) - today) / 86400000);
}

function CheckIn({ booking, owed, busy, onSubmit }) {
  const [plate, setPlate] = useState(booking.license_plate || '');
  const [time, setTime] = useState(booking.expected_arrival_time || '15:00');

  if (booking.status !== 'confirmed') return null;

  const done = Boolean(booking.online_checkin_at);
  const daysLeft = Number(booking.days_left);

  if (daysLeft < 0) return null;

  if (daysLeft > CHECKIN_OPEN_DAYS) {
    return (
      <p className="muted">
        Online inchecken en je kenteken doorgeven kan vanaf {CHECKIN_OPEN_DAYS} dagen voor aankomst.
      </p>
    );
  }

  if (owed > 0) {
    return (
      <p className="notice">
        Betaal eerst het restbedrag van {money(owed)} om online in te checken.
      </p>
    );
  }

  return (
    <form
      className="steps"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(plate, time);
      }}
    >
      <h4 style={{ margin: '0 0 8px' }}>{done ? 'Online ingecheckt' : 'Online inchecken'}</h4>

      {done && (
        <p style={{ margin: '0 0 10px' }}>
          Kenteken {booking.license_plate} · verwachte aankomst {booking.expected_arrival_time}. Je kunt
          dit tot de aankomstdag nog wijzigen.
        </p>
      )}

      <div className="grid two">
        <label>
          Kenteken
          <input
            required
            maxLength={12}
            autoComplete="off"
            placeholder="AB-123-C"
            value={plate}
            onChange={(e) => setPlate(e.target.value.toUpperCase())}
          />
        </label>

        <label>
          Verwachte aankomsttijd
          <input required type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
      </div>

      <button className="button" disabled={busy}>
        {done ? 'Gegevens bijwerken' : 'Online inchecken'}
      </button>
    </form>
  );
}

export default function Account() {
  const {
    user,
    ready,
    login,
    register,
    logout,
    updateProfile,
    changePassword,
    cancelBooking,
    checkIn,
    myBookings,
  } = useAuth();

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [regForm, setRegForm] = useState({ full_name: '', email: '', password: '' });
  const [profile, setProfile] = useState({ full_name: '', email: '', current_password: '' });
  const [pw, setPw] = useState({ current_password: '', new_password: '' });

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [bookings, setBookings] = useState([]);
  const [loadingBookings, setLoadingBookings] = useState(false);

  useEffect(() => {
    if (!user) {
      setBookings([]);
      return;
    }

    setProfile({ full_name: user.full_name, email: user.email, current_password: '' });
    setLoadingBookings(true);

    myBookings()
      .then(setBookings)
      .catch((e) => setError(e.message))
      .finally(() => setLoadingBookings(false));
  }, [user]);

  async function run(action, successMessage = '') {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');

    try {
      const message = await action();
      setNotice(message || successMessage);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function payBooking(reference) {
    const response = await fetch('/api/bookings/pay', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference }),
    });

    const result = await response.json();

    if (!response.ok) throw new Error(result.message || 'Betalen mislukt.');

    setBookings(await myBookings());

    return `Gesimuleerde betaling van ${money(result.amount)} ontvangen.`;
  }

  async function cancel(booking) {
    const free = daysUntil(booking.arrival_date) >= FREE_CANCEL_DAYS;

    const question = free
      ? 'Deze boeking annuleren? Wat je al betaalde krijg je terug (gesimuleerd).'
      : `Deze boeking annuleren? Je verblijf begint binnen ${FREE_CANCEL_DAYS} dagen, dus je krijgt niets terug.`;

    if (!window.confirm(question)) return;

    await run(async () => {
      const result = await cancelBooking(booking.booking_reference);
      setBookings(await myBookings());

      return Number(result.refund) > 0
        ? `Boeking geannuleerd. ${money(result.refund)} wordt terugbetaald.`
        : 'Boeking geannuleerd.';
    });
  }

  async function submitCheckIn(booking, plate, time) {
    await run(async () => {
      await checkIn(booking.booking_reference, plate, time);
      setBookings(await myBookings());
      return 'Online inchecken gelukt. Je kenteken is doorgegeven aan het park.';
    });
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
        {notice && <p className="notice" role="status">{notice}</p>}

        <section className="panel">
          <h2>Mijn reserveringen</h2>

          {loadingBookings && <p role="status">Boekingen laden…</p>}

          {!loadingBookings && bookings.length === 0 && (
            <>
              <p>Je hebt nog geen reserveringen op dit account.</p>
              <Link className="button" to="/parken">Ontdek de parken</Link>
            </>
          )}

          {bookings.map((b) => {
            const open = ['pending', 'confirmed'].includes(b.status);
            const owed = Number(b.total_amount) - Number(b.paid_amount);
            const started = daysUntil(b.arrival_date) < 0;

            return (
              <article className="panel" key={b.booking_reference}>
                <p className="muted">{b.booking_reference}</p>
                <h3>{b.park_name} · {b.accommodation_name}</h3>
                <p>{b.arrival_date} → {b.departure_date}</p>
                <p>
                  {b.adults} volw. · {b.children} kind. · {b.infants} baby’s
                  {b.pets > 0 && ` · ${b.pets} huisdier(en)`}
                </p>
                <p>
                  <strong>{STATUS[b.status] || b.status}</strong> · Totaal{' '}
                  {money(b.total_amount)} · Betaald {money(b.paid_amount)}
                </p>

                {open && owed > 0 && (
                  <button className="button" disabled={busy} onClick={() => run(() => payBooking(b.booking_reference))}>
                    {Number(b.paid_amount) === 0 && b.payment_plan === 'deposit'
                      ? `Betaal aanbetaling (${money(b.deposit_amount)})`
                      : Number(b.paid_amount) === 0
                      ? `Betaal nu (${money(b.total_amount)})`
                      : `Betaal restbedrag (${money(owed)})`}
                  </button>
                )}

                {open && !started && (
                  <button
                    className="button"
                    style={{ marginLeft: 8 }}
                    disabled={busy}
                    onClick={() => cancel(b)}
                  >
                    Annuleren
                  </button>
                )}

                <CheckIn
                  booking={b}
                  owed={owed}
                  busy={busy}
                  onSubmit={(plate, time) => submitCheckIn(b, plate, time)}
                />
              </article>
            );
          })}

          <p className="muted">
            Gratis annuleren kan tot {FREE_CANCEL_DAYS} dagen voor aankomst. Daarna
            geen terugbetaling.
          </p>
        </section>

                <MyServiceBookings />

        <div className="grid two">
          <form
            className="panel"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await updateProfile(profile.full_name, profile.email, profile.current_password);
                setProfile((p) => ({ ...p, current_password: '' }));
                return 'Je gegevens zijn bijgewerkt.';
              });
            }}
          >
            <h2>Gegevens wijzigen</h2>

            <label>
              Naam
              <input
                required
                maxLength={150}
                value={profile.full_name}
                onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
              />
            </label>

            <label>
              E-mail
              <input
                required
                type="email"
                value={profile.email}
                onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              />
            </label>

            <label>
              Huidig wachtwoord
              <input
                required
                type="password"
                autoComplete="current-password"
                value={profile.current_password}
                onChange={(e) => setProfile({ ...profile, current_password: e.target.value })}
              />
            </label>

            <button className="button" disabled={busy}>Opslaan</button>
          </form>

          <form
            className="panel"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await changePassword(pw.current_password, pw.new_password);
                setPw({ current_password: '', new_password: '' });
                return 'Je wachtwoord is gewijzigd. Andere apparaten zijn uitgelogd.';
              });
            }}
          >
            <h2>Wachtwoord wijzigen</h2>

            <label>
              Huidig wachtwoord
              <input
                required
                type="password"
                autoComplete="current-password"
                value={pw.current_password}
                onChange={(e) => setPw({ ...pw, current_password: e.target.value })}
              />
            </label>

            <label>
              Nieuw wachtwoord (minimaal 10 tekens)
              <input
                required
                type="password"
                minLength={10}
                autoComplete="new-password"
                value={pw.new_password}
                onChange={(e) => setPw({ ...pw, new_password: e.target.value })}
              />
            </label>

            <button className="button" disabled={busy}>Wachtwoord wijzigen</button>
          </form>
        </div>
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