import { useEffect, useState } from 'react';
import ParkImageUploader from '../components/ParkImageUploader.jsx';
import '../styles/admin.css';
import ParkManagement from '../components/ParkManagement.jsx';

function money(value) {
  return new Intl.NumberFormat('nl-NL', {
    style: 'currency',
    currency: 'EUR',
  }).format(Number(value));
}

async function readResponse(response) {
  let result;

  try {
    result = await response.json();
  } catch {
    throw new Error(
      `Geen geldig API-antwoord (HTTP ${response.status}). ` +
        'Controleer de backend en Vite-proxy.'
    );
  }

  if (!response.ok) {
    throw new Error(
      result?.message ||
        `Verzoek mislukt (HTTP ${response.status}).`
    );
  }

  return result;
}

function ParkEditor({ park, request }) {
  const [form, setForm] = useState({
    name: park.name,
    description: park.description || '',
    image_url: park.image_url || '',
    is_active: Boolean(park.is_active),
  });

  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  function update(field, value) {
    setMessage('');

    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  async function save(event) {
    event.preventDefault();

    if (saving) return;

    if (
      !window.confirm(
        'Deze parkgegevens opslaan in PostgreSQL?'
      )
    ) {
      return;
    }

    setSaving(true);
    setMessage('');

    try {
      await request(`/parks/${park.id}`, {
        method: 'PUT',
        body: JSON.stringify(form),
      });

      setMessage('Park opgeslagen.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="panel" onSubmit={save}>
      <h3>{park.name}</h3>

      <label>
        Parknaam
        <input
          required
          maxLength={150}
          value={form.name}
          disabled={saving}
          onChange={(event) =>
            update('name', event.target.value)
          }
        />
      </label>

      <label>
        Beschrijving
        <textarea
          rows={4}
          maxLength={10000}
          value={form.description}
          disabled={saving}
          onChange={(event) =>
            update('description', event.target.value)
          }
        />
      </label>

      <ParkImageUploader
        parkId={park.id}
        imageUrl={form.image_url}
        request={request}
        disabled={saving}
        onUploaded={(imageUrl) => {
          update('image_url', imageUrl);
        }}
      />

      <p className="muted">
        De foto wordt opgeslagen via Afbeelding uploaden.
        Wacht tot de upload klaar is voordat je de overige
        parkgegevens opslaat.
      </p>

      <label className="check">
        <input
          type="checkbox"
          checked={form.is_active}
          disabled={saving}
          onChange={(event) =>
            update('is_active', event.target.checked)
          }
        />
        Park actief
      </label>

      <button
        className="button"
        type="submit"
        disabled={saving}
      >
        {saving ? 'Opslaan…' : 'Park opslaan'}
      </button>

      <p role="status">{message}</p>
    </form>
  );
}

function PriceEditor({ accommodation, request }) {
  const [price, setPrice] = useState(
    String(accommodation.base_price_per_night)
  );

  const [active, setActive] = useState(
    Boolean(accommodation.is_active)
  );

  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  async function save(event) {
    event.preventDefault();

    if (saving) return;

    if (
      !window.confirm(
        'Deze prijs en actief-status opslaan?'
      )
    ) {
      return;
    }

    setSaving(true);
    setMessage('');

    try {
      await request(
        `/accommodations/${accommodation.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            base_price_per_night: price,
            is_active: active,
          }),
        }
      );

      setMessage('Accommodatie opgeslagen.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="panel" onSubmit={save}>
      <h3>{accommodation.name}</h3>

      <p>
        {accommodation.park_name} · Unit{' '}
        {accommodation.unit_number}
      </p>

      <label>
        Basisprijs per nacht (€)
        <input
          required
          type="number"
          min="0"
          max="99999999.99"
          step="0.01"
          value={price}
          disabled={saving}
          onChange={(event) => {
            setMessage('');
            setPrice(event.target.value);
          }}
        />
      </label>

      <label className="check">
        <input
          type="checkbox"
          checked={active}
          disabled={saving}
          onChange={(event) => {
            setMessage('');
            setActive(event.target.checked);
          }}
        />
        Accommodatie actief
      </label>

      <button
        className="button"
        type="submit"
        disabled={saving}
      >
        {saving ? 'Opslaan…' : 'Prijs opslaan'}
      </button>

      <p role="status">{message}</p>
    </form>
  );
}

export default function AdminDashboard() {
  const [token, setToken] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [tab, setTab] = useState('stats');

  const [month, setMonth] = useState(() => {
    const date = new Date();

    return `${date.getFullYear()}-${String(
      date.getMonth() + 1
    ).padStart(2, '0')}`;
  });

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);

  const [resultState, setResultState] = useState({
    key: '',
    data: null,
    loading: false,
    error: '',
  });

  let endpoint;

  if (tab === 'stats') {
    const parameters = new URLSearchParams({ month });
    endpoint = `/stats?${parameters}`;
  } else if (tab === 'bookings') {
    const parameters = new URLSearchParams({
      q: search,
      page: String(page),
    });

    endpoint = `/bookings?${parameters}`;
  } else if (tab === 'parks') {
    endpoint = '/parks';
  } else {
    endpoint = '/accommodations';
  }

  const requestKey = `${endpoint}|${refresh}`;

  async function request(path, options = {}) {
    const headers = new Headers(options.headers);

    headers.set(
      'Authorization',
      `Bearer ${token}`
    );

    if (options.body instanceof FormData) {
      headers.delete('Content-Type');
    } else if (options.body !== undefined) {
      headers.set(
        'Content-Type',
        'application/json'
      );
    }

    const response = await fetch(
      `/api/admin${path}`,
      {
        ...options,
        headers,
      }
    );

    return readResponse(response);
  }

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    setResultState({
      key: requestKey,
      data: null,
      loading: true,
      error: '',
    });

    async function loadData() {
      try {
        const response = await fetch(
          `/api/admin${endpoint}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
          }
        );

        const result = await readResponse(response);

        const validResult =
          tab === 'bookings'
            ? Array.isArray(result?.items)
            : Array.isArray(result);

        if (!validResult) {
          throw new Error(
            tab === 'bookings'
              ? 'De boekingen-API geeft een onverwacht formaat terug. Verwacht een object met een items-array.'
              : 'De API geeft een onverwacht formaat terug. Verwacht een array.'
          );
        }

        if (!controller.signal.aborted) {
          setResultState({
            key: requestKey,
            data: result,
            loading: false,
            error: '',
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setResultState({
            key: requestKey,
            data: null,
            loading: false,
            error: error.message,
          });
        }
      }
    }

    loadData();

    return () => {
      controller.abort();
    };
  }, [token, endpoint, requestKey, tab]);

  const currentResult =
    resultState.key === requestKey;

  const loading =
    Boolean(token) &&
    (!currentResult || resultState.loading);

  const error = currentResult
    ? resultState.error
    : '';

  const data = currentResult
    ? resultState.data
    : null;

  const ready =
    Boolean(token) &&
    !loading &&
    !error &&
    data !== null;

  const statistics =
    ready && tab === 'stats' && Array.isArray(data)
      ? data
      : [];

  const occupiedNights = statistics.reduce(
    (total, park) =>
      total + Number(park.occupied_nights || 0),
    0
  );

  const availableNights = statistics.reduce(
    (total, park) =>
      total + Number(park.available_nights || 0),
    0
  );

  const totalArrivals = statistics.reduce(
    (total, park) =>
      total + Number(park.arrivals || 0),
    0
  );

  const totalReceipts = statistics.reduce(
    (total, park) =>
      total + Number(park.net_receipts || 0),
    0
  );

  function lockDashboard() {
    setToken('');
    setTokenInput('');

    setResultState({
      key: '',
      data: null,
      loading: false,
      error: '',
    });
  }

  if (!token) {
    return (
      <section className="panel admin-login">
        <h1>Beheeromgeving</h1>

        <p>
          Vul de ADMIN_TOKEN uit server/.env in om
          de lokale beheeromgeving te openen.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault();

            const value = tokenInput.trim();

            

            setResultState({
              key: '',
              data: null,
              loading: false,
              error: '',
            });

            setToken(value);
            setTokenInput('');
          }}
        >
          <label>
            Beheersleutel
            <input
              required
              type="password"
              minLength={3}
              autoComplete="off"
              value={tokenInput}
              onChange={(event) =>
                setTokenInput(event.target.value)
              }
            />
          </label>

          <button
            className="button"
            type="submit"
          >
            Dashboard openen
          </button>
        </form>

        <p className="muted">
          Gebruik een beheersleutel van minimaal
          32 tekens. De sleutel wordt niet opgeslagen
          en moet na vernieuwen opnieuw worden
          ingevoerd. Deze omgeving is bedoeld voor
          lokale ontwikkeling.
        </p>
      </section>
    );
  }

  return (
    <>
      <div className="admin-heading">
        <h1>Beheerdashboard</h1>

        <button
          className="button"
          type="button"
          onClick={lockDashboard}
        >
          Vergrendelen
        </button>
      </div>

      <p className="notice">
        Park- en prijswijzigingen worden via de API
        opgeslagen in PostgreSQL. Bestaande
        boekingsprijzen worden niet aangepast.
      </p>

      <div className="admin-tabs">
        {[
          ['stats', 'Overzicht'],
          ['bookings', 'Boekingen'],
          ['parks', 'Parken en foto’s'],
          ['prices', 'Prijzen'],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={
              tab === value ? 'selected' : ''
            }
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}

        <button
          type="button"
          onClick={() =>
            setRefresh((previous) => previous + 1)
          }
        >
          Vernieuwen
        </button>
      </div>

      {tab === 'stats' && (
        <label className="admin-month">
          Maand
          <input
            type="month"
            min="2000-01"
            max="2100-12"
            value={month}
            onChange={(event) => {
              if (event.target.value) {
                setMonth(event.target.value);
              }
            }}
          />
        </label>
      )}

      {tab === 'bookings' && (
        <form
          className="admin-search"
          onSubmit={(event) => {
            event.preventDefault();

            setPage(1);
            setSearch(searchInput.trim());
            setRefresh((previous) => previous + 1);
          }}
        >
          <label>
            Zoek op nummer, naam of e-mail
            <input
              maxLength={100}
              value={searchInput}
              onChange={(event) =>
                setSearchInput(event.target.value)
              }
            />
          </label>

          <button
            className="button"
            type="submit"
          >
            Zoeken
          </button>
        </form>
      )}

      {loading && (
        <p role="status">Gegevens laden…</p>
      )}

      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}

      {ready && tab === 'stats' && (
        <>
          <div className="grid three">
            <div className="panel">
              <p>Bezetting</p>

              <h2>
                {availableNights
                  ? `${Math.round(
                      (100 * occupiedNights) /
                        availableNights
                    )}%`
                  : '—'}
              </h2>

              <p>
                {occupiedNights} van{' '}
                {availableNights} unitnachten
              </p>
            </div>

            <div className="panel">
              <p>Aankomsten in deze maand</p>
              <h2>{totalArrivals}</h2>
            </div>

            <div className="panel">
              <p>
                Netto ontvangen EUR-betalingen
              </p>
              <h2>{money(totalReceipts)}</h2>
            </div>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Park</th>
                  <th>Actieve units</th>
                  <th>Bezetting</th>
                  <th>Aankomsten</th>
                  <th>Netto ontvangen</th>
                </tr>
              </thead>

              <tbody>
                {statistics.map((park) => (
                  <tr key={park.id}>
                    <td>{park.name}</td>
                    <td>{park.units}</td>

                    <td>
                      {Number(
                        park.available_nights
                      )
                        ? `${park.occupancy}%`
                        : '—'}
                    </td>

                    <td>{park.arrivals}</td>

                    <td>
                      {money(park.net_receipts)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {statistics.length === 0 && (
            <p>Geen overzichtsgegevens gevonden.</p>
          )}

          <p className="muted">
            Bezetting gebruikt bevestigde,
            ingecheckte en voltooide boekingen en
            de huidige actieve accommodaties.
            Pending boekingen en
            onderhoudsblokkades worden niet
            meegerekend. Netto ontvangen is
            betalingen minus refunds op
            betaaldatum, niet boekhoudkundige omzet.
          </p>
        </>
      )}

            {ready && tab === 'bookings' && (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Referentie</th>
                  <th>Gast</th>
                  <th>Park / unit</th>
                  <th>Aankomst</th>
                  <th>Vertrek</th>
                  <th>Status</th>
                  <th>Totaal</th>
                  <th>Betaald</th>
                  <th>Zorgteam</th>
                  <th>Kenteken</th>
                </tr>
              </thead>

              <tbody>
                {data.items.map((booking) => (
                  <tr key={booking.id}>
                    <td>{booking.booking_reference}</td>

                    <td>
                      {booking.contact_first_name} {booking.contact_last_name}
                      <br />
                      <small>{booking.contact_email}</small>
                    </td>

                    <td>
                      {booking.park_name} / {booking.unit_number}
                    </td>

                    <td>{booking.arrival_date}</td>
                    <td>{booking.departure_date}</td>
                    <td>{booking.status}</td>
                    <td>{money(booking.total_amount)}</td>
                    <td>{money(booking.paid_amount)}</td>

                    <td>
                      {booking.needs_care_team ? 'Ja' : '—'}
                      {booking.accessibility_notes && (
                        <>
                          <br />
                          <small>{booking.accessibility_notes}</small>
                        </>
                      )}
                    </td>

                    <td>
                      {booking.license_plate || '—'}
                      {booking.online_checkin_at && (
                        <>
                          <br />
                          <small>Online ingecheckt</small>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.items.length === 0 && <p>Geen boekingen gevonden.</p>}

          <div className="admin-pagination">
            <button
              type="button"
              disabled={page === 1}
              onClick={() => setPage((previous) => previous - 1)}
            >
              Vorige
            </button>

            <span>Pagina {page}</span>

            <button
              type="button"
              disabled={!data.hasMore}
              onClick={() => setPage((previous) => previous + 1)}
            >
              Volgende
            </button>
          </div>

          <p className="muted">Boekingen zijn hier alleen-lezen.</p>
        </>
      )}

      {tab === 'parks' && (
          <ParkManagement
            request={request}
            onChanged={() => {
              setRefresh((previous) => previous + 1);
            }}
          />
        )}

      {ready && tab === 'parks' && (
        <>
          <p className="muted">
            Kies een afbeelding vanaf je computer
            en klik op Afbeelding uploaden.
            Gebruik Park opslaan voor de overige
            parkgegevens.
          </p>

          {data.length === 0 && (
            <p>Geen parken gevonden.</p>
          )}

          <div className="grid two">
            {data.map((park) => (
              <ParkEditor
                key={`${park.id}-${refresh}`}
                park={park}
                request={request}
              />
            ))}
          </div>
        </>
      )}

      {ready && tab === 'prices' && (
        <>
          <p>
            Dit wijzigt de basisprijs per
            accommodatie. Seizoensprijzen worden
            niet aangepast.
          </p>

          {data.length === 0 && (
            <p>
              Geen accommodaties gevonden.
            </p>
          )}

          <div className="grid two">
            {data.map((accommodation) => (
              <PriceEditor
                key={accommodation.id}
                accommodation={accommodation}
                request={request}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}