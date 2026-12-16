import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import Calendar from '../components/Calendar';
import useAuth from '../hooks/useAuth';
import useParks from '../hooks/useParks';
import { money } from '../utils/format';
import '../styles/booking.css';

const DEPOSIT_RATE = 0.3;

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(value, n) {
  const d = new Date(`${value}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function nightsBetween(a, b) {
  if (!a || !b) return 0;
  const diff = (new Date(b) - new Date(a)) / 86400000;
  return diff > 0 ? Math.round(diff) : 0;
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error('Geen geldig API-antwoord. Controleer de backend.');
  }

  if (!response.ok) throw new Error(data?.message || 'Er ging iets mis.');

  return data;
}

function Stepper({ id, label, value, min, max, onChange }) {
  const set = (n) => onChange(Math.max(min, Math.min(max, n)));

  return (
    <div className="bk-field">
      <span className="bk-label" id={`${id}-label`}>{label}</span>

      <div className="bk-stepper" role="group" aria-labelledby={`${id}-label`}>
        <button type="button" onClick={() => set(value - 1)} disabled={value <= min} aria-label={`Minder: ${label}`}>
          −
        </button>
        <output aria-live="polite">{value}</output>
        <button type="button" onClick={() => set(value + 1)} disabled={value >= max} aria-label={`Meer: ${label}`}>
          +
        </button>
      </div>
    </div>
  );
}

export default function Booking() {
  const [params] = useSearchParams();
  const auth = useAuth();
  const user = auth?.user;
  const { parks } = useParks();

  const [step, setStep] = useState(1);
  const [accommodations, setAccommodations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [blocked, setBlocked] = useState([]);
  const [extras, setExtras] = useState([]);
  const [extraQty, setExtraQty] = useState({});
  const [plan, setPlan] = useState('full');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [booking, setBooking] = useState(null);
  const [payResult, setPayResult] = useState(null);
  const [payError, setPayError] = useState('');

  const [form, setForm] = useState(() => ({
    accommodation_id: params.get('accommodation') || '',
    arrival_date: params.get('arrival') || '',
    departure_date: params.get('departure') || '',
    adults: Math.max(1, Math.min(100, Number.parseInt(params.get('guests'), 10) || 2)),
    children: 0,
    infants: 0,
    pets: 0,
    needs_care_team: false,
    accessibility_notes: '',
    contact_first_name: '',
    contact_last_name: '',
    contact_email: '',
    contact_phone: '',
  }));

  const update = (field, value) => setForm((previous) => ({ ...previous, [field]: value }));

  useEffect(() => {
    if (!user) return;

    const [first = '', ...rest] = String(user.full_name || '').split(' ');

    setForm((previous) => ({
      ...previous,
      contact_email: previous.contact_email || user.email,
      contact_first_name: previous.contact_first_name || first,
      contact_last_name: previous.contact_last_name || rest.join(' '),
    }));
  }, [user]);

  useEffect(() => {
    const controller = new AbortController();

    api('/api/bookings/accommodations', { signal: controller.signal })
      .then((result) => {
        if (!Array.isArray(result)) throw new Error('Ongeldig API-antwoord.');
        setAccommodations(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError('Accommodaties konden niet worden geladen. Controleer de backend en probeer opnieuw.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!form.accommodation_id) {
      setBlocked([]);
      return;
    }

    const controller = new AbortController();

    api(`/api/bookings/blocked?accommodation=${form.accommodation_id}`, { signal: controller.signal })
      .then((ranges) => Array.isArray(ranges) && setBlocked(ranges))
      .catch(() => {});

    return () => controller.abort();
  }, [form.accommodation_id]);

  const selected = accommodations.find((a) => String(a.id) === String(form.accommodation_id));
  const park = parks.find((p) => String(p.id) === String(selected?.park_id));

  useEffect(() => {
    setExtraQty({});

    if (!selected) {
      setExtras([]);
      return;
    }

    const controller = new AbortController();

    api(`/api/bookings/extras?park=${selected.park_id}`, { signal: controller.signal })
      .then((list) => Array.isArray(list) && setExtras(list))
      .catch(() => {});

    return () => controller.abort();
  }, [selected?.park_id]);

  const bookedNights = useMemo(() => {
    const set = new Set();

    for (const { arrival, departure } of blocked) {
      for (let d = arrival; d < departure; d = addDays(d, 1)) set.add(d);
    }

    return set;
  }, [blocked]);

  const guestCount = Number(form.adults) + Number(form.children) + Number(form.infants);
  const nights = nightsBetween(form.arrival_date, form.departure_date);
  const stayEstimate = selected ? nights * Number(selected.base_price_per_night) : 0;

  const extrasTotal = extras.reduce(
    (sum, item) => sum + Number(item.unit_price) * (extraQty[item.id] || 0),
    0
  );

  const estimate = stayEstimate + extrasTotal;
  const depositEstimate = Math.round(estimate * DEPOSIT_RATE * 100) / 100;
  const dueNow = plan === 'deposit' ? depositEstimate : estimate;

  function pickAccommodation(value) {
    setForm((previous) => ({ ...previous, accommodation_id: value, arrival_date: '', departure_date: '' }));
  }

  function changeArrival(value) {
    setForm((previous) => ({
      ...previous,
      arrival_date: value,
      departure_date: previous.departure_date && previous.departure_date <= value ? '' : previous.departure_date,
    }));
  }

  function fail(message) {
    setError(message);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function goNext(event) {
    event.preventDefault();
    setError('');

    if (!selected) return fail('Kies eerst een accommodatie.');
    if (!form.arrival_date || !form.departure_date) return fail('Kies je aankomst- en vertrekdatum.');
    if (form.departure_date <= form.arrival_date) return fail('De vertrekdatum moet na de aankomstdatum liggen.');
    if (form.arrival_date < todayIso()) return fail('De aankomst mag niet in het verleden liggen.');

    for (let d = form.arrival_date; d < form.departure_date; d = addDays(d, 1)) {
      if (bookedNights.has(d)) return fail('Deze accommodatie is bezet in de gekozen periode.');
    }

    if (guestCount > selected.max_guests) {
      return fail(`Deze accommodatie is voor maximaal ${selected.max_guests} personen.`);
    }

    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function back() {
    setError('');
    setStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function pay(reference) {
    setPayError('');

    try {
      const paid = await api('/api/bookings/pay', {
        method: 'POST',
        body: JSON.stringify({ reference, email: form.contact_email }),
      });

      setPayResult(paid);
      setBooking((previous) => ({ ...previous, status: 'confirmed' }));
    } catch (e) {
      setPayError(e.message);
    }
  }

  async function confirmAndPay() {
    if (saving) return;

    setSaving(true);
    setError('');

    let created;

    try {
      const chosen = Object.entries(extraQty)
        .filter(([, quantity]) => quantity > 0)
        .map(([extra_id, quantity]) => ({ extra_id, quantity }));

      created = await api('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({ ...form, extras: chosen, payment_plan: plan }),
      });
    } catch (e) {
      setSaving(false);
      fail(e.message);
      return;
    }

    setBooking(created);
    await pay(created.booking_reference);
    setSaving(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (booking) {
    const paid = Boolean(payResult);
    const deposit = booking.payment_plan === 'deposit';

    return (
      <div className="bk">
        <section className="bk-card bk-done">
          <div className={`bk-done-icon ${paid ? '' : 'warn'}`}>{paid ? '✓' : '!'}</div>

          <h1 className="bk-title">{paid ? 'Bedankt voor je reservering' : 'Reservering opgeslagen'}</h1>
          <p className="muted">Boekingsnummer: {booking.booking_reference}</p>

          <dl>
            <div className="bk-row"><span>Accommodatie</span><b>{selected?.name} — {selected?.park_name}</b></div>
            <div className="bk-row"><span>Verblijf</span><b>{booking.arrival_date} t/m {booking.departure_date}</b></div>
            <div className="bk-row"><span>Verblijf (incl. seizoen)</span><b>{money(booking.accommodation_total)}</b></div>
            <div className="bk-row"><span>Extra’s</span><b>{money(booking.extras_total)}</b></div>
            <div className="bk-row"><span>Totaal</span><b>{money(booking.total_amount)}</b></div>

            {paid && (
              <>
                <div className="bk-row">
                  <span>{payResult.kind === 'deposit' ? 'Aanbetaling ontvangen' : 'Betaald'}</span>
                  <b>{money(payResult.amount)}</b>
                </div>
                {Number(payResult.remaining) > 0 && (
                  <div className="bk-row"><span>Nog te betalen</span><b>{money(payResult.remaining)}</b></div>
                )}
              </>
            )}
          </dl>

          {paid ? (
            <p className="notice">
              Demonstratie: dit was een gesimuleerde betaling, er is geen geld afgeschreven.
              {deposit && Number(payResult.remaining) > 0 && ' Het restbedrag betaal je via Mijn account.'}
            </p>
          ) : (
            <>
              <p className="notice" role="alert">
                De betaling is niet gelukt{payError ? `: ${payError}` : '.'} Je reservering blijft 30 minuten
                gereserveerd. Probeer het opnieuw of betaal later via Mijn account.
              </p>

              <button className="button" disabled={saving} onClick={() => pay(booking.booking_reference)}>
                Opnieuw betalen
              </button>
            </>
          )}

          <p style={{ marginTop: 22 }}>
            <Link className="bk-link" to="/account">Naar mijn reserveringen</Link>
            {' · '}
            <Link className="bk-link" to="/">Terug naar home</Link>
          </p>
        </section>
      </div>
    );
  }

  const subtitle = step === 1 ? 'Stap 1 van 2 · Gegevens & verblijf' : 'Stap 2 van 2 · Extra’s & betalen';

  return (
    <div className="bk">
      <h1 className="bk-title">Verblijf reserveren</h1>
      <p className="bk-step">{subtitle}</p>



      {error && <p className="notice" role="alert">{error}</p>}

      {loading ? (
        <p role="status">Accommodaties laden…</p>
      ) : accommodations.length === 0 ? (
        <p>Geen accommodaties geladen. Controleer of er actieve parken en accommodaties in de database staan.</p>
      ) : (
        <div className="bk-grid">
          <div>
            {step === 1 && (
              <form onSubmit={goNext}>
                <section className="bk-card">
                  <h2>Geselecteerde accommodatie</h2>

                  {selected ? (
                    <div className="bk-selected">
                      {park?.image_url ? <img src={park.image_url} alt="" /> : <div className="bk-thumb" />}

                      <div className="bk-selected-info">
                        <strong>{selected.name} — Unit {selected.unit_number}</strong>
                        <small>{selected.park_name} · max. {selected.max_guests} personen</small>
                        <small>Basisprijs {money(selected.base_price_per_night)} / nacht</small>
                      </div>

                      <Link className="bk-link" to={`/parken/${selected.park_id}`}>Wijzig accommodatie</Link>
                    </div>
                  ) : (
                    <label className="bk-field">
                      <span className="bk-label">Accommodatie</span>
                      <select required value={form.accommodation_id} onChange={(e) => pickAccommodation(e.target.value)}>
                        <option value="">Kies een accommodatie</option>
                        {accommodations.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.park_name} — {item.name} — unit {item.unit_number} — max. {item.max_guests} p. — {money(item.base_price_per_night)}/nacht
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </section>

                <section className="bk-card">
                  <h2>Reisgezelschap & data</h2>

                  <div className="bk-fields two">
                    <label className="bk-field">
                      <span className="bk-label">Aankomst</span>
                      <input
                        required
                        type="date"
                        min={todayIso()}
                        value={form.arrival_date}
                        onChange={(e) => changeArrival(e.target.value)}
                      />
                    </label>

                    <label className="bk-field">
                      <span className="bk-label">Vertrek</span>
                      <input
                        required
                        type="date"
                        min={form.arrival_date || todayIso()}
                        value={form.departure_date}
                        onChange={(e) => update('departure_date', e.target.value)}
                      />
                    </label>
                  </div>

                  {selected && (
                    <div style={{ marginBottom: 20 }}>
                      <Calendar
                        bookedNights={bookedNights}
                        arrival={form.arrival_date}
                        departure={form.departure_date}
                        onChange={(a, d) => setForm((previous) => ({ ...previous, arrival_date: a, departure_date: d }))}
                      />
                    </div>
                  )}

                  <div className="bk-fields three">
                    <Stepper id="adults" label="Volwassenen" value={form.adults} min={1} max={20} onChange={(v) => update('adults', v)} />
                    <Stepper id="children" label="Kinderen (2–12)" value={form.children} min={0} max={20} onChange={(v) => update('children', v)} />
                    <Stepper id="infants" label="Baby’s (0–1)" value={form.infants} min={0} max={10} onChange={(v) => update('infants', v)} />
                  </div>

                  <div className="bk-fields two">
                    <Stepper id="pets" label="Huisdieren" value={form.pets} min={0} max={4} onChange={(v) => update('pets', v)} />
                  </div>

                  {selected && (
                    <p className="bk-hint">
                      {guestCount} van max. {selected.max_guests} personen. Huisdieren tellen niet mee.
                    </p>
                  )}
                </section>

                <section className="bk-card">
                  <h2>Toegankelijkheid & zorg</h2>

                  <label className="bk-check" style={{ marginBottom: 14 }}>
                    <input
                      type="checkbox"
                      checked={form.needs_care_team}
                      onChange={(e) => update('needs_care_team', e.target.checked)}
                    />
                    Ik wil contact met het zorgteam (beperking of verminderde mobiliteit)
                  </label>

                  <label className="bk-field">
                    <span className="bk-label">Toelichting (optioneel)</span>
                    <textarea
                      rows="3"
                      maxLength={1000}
                      value={form.accessibility_notes}
                      onChange={(e) => update('accessibility_notes', e.target.value)}
                      placeholder="Bijvoorbeeld rolstoeltoegankelijk, geen trappen, begeleiding nodig"
                    />
                  </label>
                </section>

                <section className="bk-card">
                  <h2>Contactgegevens</h2>

                  <div className="bk-fields two">
                    <label className="bk-field">
                      <span className="bk-label">Voornaam</span>
                      <input
                        required
                        type="text"
                        maxLength={100}
                        autoComplete="given-name"
                        placeholder="Voornaam"
                        value={form.contact_first_name}
                        onChange={(e) => update('contact_first_name', e.target.value)}
                      />
                    </label>

                    <label className="bk-field">
                      <span className="bk-label">Achternaam</span>
                      <input
                        required
                        type="text"
                        maxLength={100}
                        autoComplete="family-name"
                        placeholder="Achternaam"
                        value={form.contact_last_name}
                        onChange={(e) => update('contact_last_name', e.target.value)}
                      />
                    </label>
                  </div>

                  <div className="bk-fields">
                    <label className="bk-field">
                      <span className="bk-label">E-mailadres</span>
                      <input
                        required
                        type="email"
                        maxLength={254}
                        autoComplete="email"
                        placeholder="E-mailadres"
                        value={form.contact_email}
                        onChange={(e) => update('contact_email', e.target.value)}
                      />
                    </label>

                    <label className="bk-field">
                      <span className="bk-label">Telefoonnummer</span>
                      <input
                        type="tel"
                        maxLength={30}
                        autoComplete="tel"
                        placeholder="Telefoonnummer"
                        value={form.contact_phone}
                        onChange={(e) => update('contact_phone', e.target.value)}
                      />
                    </label>
                  </div>
                </section>

                <div className="bk-actions">
                  <button className="button" type="submit">Verder naar betalen →</button>
                  <Link className="bk-back" to="/parken">Terug naar overzicht</Link>
                </div>

                <p className="bk-fineprint">
                  De definitieve prijs wordt bij het opslaan berekend. Seizoenstarieven kunnen afwijken.
                  Je gegevens worden alleen voor deze reservering gebruikt.
                </p>
              </form>
            )}

            {step === 2 && (
              <>
                <section className="bk-card">
                  <h2>Extra’s bijboeken</h2>

                  {extras.length === 0 ? (
                    <p className="muted">Er zijn bij dit park geen extra’s beschikbaar.</p>
                  ) : (
                    extras.map((item) => (
                      <div className="bk-extra" key={item.id}>
                        <div>
                          <strong>{item.name}</strong>
                          <br />
                          <small>{money(item.unit_price)} per stuk</small>
                        </div>

                        <Stepper
                          id={`extra-${item.id}`}
                          label={item.name}
                          value={extraQty[item.id] || 0}
                          min={0}
                          max={20}
                          onChange={(v) => setExtraQty((previous) => ({ ...previous, [item.id]: v }))}
                        />
                      </div>
                    ))
                  )}
                </section>

                <section className="bk-card">
                  <h2>Hoe wil je betalen?</h2>

                  <div className="bk-plans">
                    <label className={`bk-plan ${plan === 'full' ? 'on' : ''}`}>
                      <input type="radio" name="plan" checked={plan === 'full'} onChange={() => setPlan('full')} />
                      <span>
                        <strong>Direct volledig betalen</strong>
                        <small>Je betaalt nu het hele bedrag.</small>
                      </span>
                      <b>{money(estimate)}</b>
                    </label>

                    <label className={`bk-plan ${plan === 'deposit' ? 'on' : ''}`}>
                      <input type="radio" name="plan" checked={plan === 'deposit'} onChange={() => setPlan('deposit')} />
                      <span>
                        <strong>Gespreid betalen: 30% aanbetaling</strong>
                        <small>De rest betaal je later via Mijn account.</small>
                      </span>
                      <b>{money(depositEstimate)}</b>
                    </label>
                  </div>

                  <p className="bk-hint">Bedragen zijn een schatting. Het definitieve bedrag wordt bij het opslaan berekend.</p>
                </section>

                <section className="bk-card">
                  <h2>Jouw gegevens</h2>

                  <div className="bk-recap">
                    <div><span>Verblijf</span><b>{form.arrival_date} t/m {form.departure_date}</b></div>
                    <div><span>Gasten</span><b>{form.adults} volw. · {form.children} kind. · {form.infants} baby’s{form.pets > 0 ? ` · ${form.pets} huisdier(en)` : ''}</b></div>
                    <div><span>Naam</span><b>{form.contact_first_name} {form.contact_last_name}</b></div>
                    <div><span>E-mail</span><b>{form.contact_email}</b></div>
                    {form.needs_care_team && <div><span>Zorgteam</span><b>Ja</b></div>}
                  </div>
                </section>

                <div className="bk-actions">
                  <button className="button" type="button" disabled={saving} onClick={confirmAndPay}>
                    {saving ? 'Bezig met betalen…' : `Betaal ${money(dueNow)} (gesimuleerd) →`}
                  </button>
                  <button className="bk-back" type="button" disabled={saving} onClick={back}>← Terug naar gegevens</button>
                </div>

                <p className="bk-fineprint">
                  Gratis annuleren kan tot 14 dagen voor aankomst. Onbetaalde reserveringen verlopen na 30 minuten.
                </p>
              </>
            )}
          </div>

          <aside className="bk-summary" aria-label="Jouw verblijfoverzicht">
            <h2>Jouw verblijfoverzicht</h2>

            {selected ? (
              <div className="bk-sum-head">
                {park?.image_url ? <img className="bk-thumb" src={park.image_url} alt="" /> : <div className="bk-thumb" />}
                <strong>{selected.name} — {selected.park_name}</strong>
              </div>
            ) : (
              <p className="muted">Kies een accommodatie om het overzicht te zien.</p>
            )}

            {selected && (
              <>
                <div className="bk-row"><span>Basisprijs (per nacht)</span><b>{money(selected.base_price_per_night)}</b></div>
                <div className="bk-row"><span>Gasten</span><b>{form.adults} volw.{form.children > 0 ? ` · ${form.children} kind.` : ''}{form.infants > 0 ? ` · ${form.infants} baby’s` : ''}</b></div>
                <div className="bk-row">
                  <span>Verblijfsduur</span>
                  <b>{nights > 0 ? `${nights} ${nights === 1 ? 'nacht' : 'nachten'}` : 'Selecteer datums'}</b>
                </div>

                {nights > 0 && (
                  <div className="bk-row"><span>Verblijf</span><b>{money(stayEstimate)}</b></div>
                )}

                {extrasTotal > 0 && (
                  <div className="bk-row"><span>Extra’s</span><b>{money(extrasTotal)}</b></div>
                )}

                <hr />

                <div className="bk-total">
                  <span>Geschatte totaalprijs</span>
                  <span>{money(nights > 0 ? estimate : Number(selected.base_price_per_night))}</span>
                </div>

                {step === 2 && (
                  <div className="bk-row" style={{ marginTop: 8 }}>
                    <span>Nu te betalen</span>
                    <b>{money(dueNow)}</b>
                  </div>
                )}

                <p className="muted" style={{ margin: '6px 0 0' }}>
                  Exclusief toeristenbelasting. Seizoensprijzen worden bij het opslaan berekend.
                </p>
              </>
            )}

            <ul className="bk-checks">
              <li>Gratis parkeren bij de accommodatie</li>
              <li>Gratis wifi in de natuur</li>
              <li>Geen reserveringskosten</li>
              <li>Gratis annuleren tot 14 dagen voor aankomst</li>
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
}