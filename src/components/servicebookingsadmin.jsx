import { useEffect, useState } from 'react';

const STATUS = {
  pending: 'In afwachting',
  confirmed: 'Bevestigd',
  rejected: 'Afgewezen',
  cancelled: 'Geannuleerd',
};

export default function ServiceBookingsAdmin({ request }) {
  const [items, setItems] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setItems(await request('/service-bookings'));
    } catch (error) {
      setMessage(error.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function setStatus(id, status) {
    if (busy) return;

    setBusy(true);
    setMessage('');

    try {
      await request(`/service-bookings/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
      await load();
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="muted">
        Restaurantreserveringen zijn automatisch bevestigd. Butleraanvragen blijven in afwachting
        tot je ze bevestigt of afwijst.
      </p>

      {message && <p className="notice" role="alert">{message}</p>}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Nummer</th>
              <th>Service</th>
              <th>Gast</th>
              <th>Datum en tijd</th>
              <th>Pers.</th>
              <th>Opmerking</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>

          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td><small>{item.service_reference.slice(0, 11)}…</small></td>
                <td>
                  {item.service_name}
                  <br />
                  <small>{item.park_name}</small>
                </td>
                <td>
                  {item.contact_name}
                  <br />
                  <small>{item.contact_email}</small>
                </td>
                <td>{item.requested_date} {item.requested_time}</td>
                <td>{item.party_size}</td>
                <td><small>{item.notes || '—'}</small></td>
                <td>{STATUS[item.status] || item.status}</td>
                <td>
                  {item.status === 'pending' && (
                    <>
                      <button type="button" disabled={busy} onClick={() => setStatus(item.id, 'confirmed')}>
                        Bevestigen
                      </button>{' '}
                      <button type="button" disabled={busy} onClick={() => setStatus(item.id, 'rejected')}>
                        Afwijzen
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {items.length === 0 && <p>Nog geen servicereserveringen.</p>}
    </>
  );
}