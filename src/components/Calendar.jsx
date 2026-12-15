import { useState } from 'react';
import '../styles/calendar.css';

const MONTHS = [
  'januari', 'februari', 'maart', 'april', 'mei', 'juni',
  'juli', 'augustus', 'september', 'oktober', 'november', 'december',
];
const DAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];

function addDays(value, n) {
  const d = new Date(`${value}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function iso(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export default function Calendar({ bookedNights, arrival, departure, onChange }) {
  const today = new Date().toISOString().slice(0, 10);
  const [offset, setOffset] = useState(0);

  const base = new Date();
  const months = [0, 1].map((i) => {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + offset + i, 1));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
  });

  function rangeFree(from, to) {
    for (let d = from; d < to; d = addDays(d, 1)) {
      if (bookedNights.has(d)) return false;
    }
    return true;
  }

  function canArrive(day) {
    return day >= today && !bookedNights.has(day);
  }

  function pick(day) {
    const choosingDeparture = arrival && !departure;

    if (choosingDeparture && day > arrival && rangeFree(arrival, day)) {
      onChange(arrival, day);
    } else if (canArrive(day)) {
      onChange(day, '');
    }
  }

  function dayClass(day) {
    const classes = ['cal-day'];
    const booked = bookedNights.has(day);
    const past = day < today;

    if (booked || past) classes.push('off');
    if (booked) classes.push('booked');
    if (day === arrival || day === departure) classes.push('edge');
    if (arrival && departure && day > arrival && day < departure) classes.push('mid');

    return classes.join(' ');
  }

  function disabled(day) {
    if (arrival && !departure && day > arrival) {
      return !rangeFree(arrival, day);
    }
    return !canArrive(day);
  }

  return (
    <div className="cal">
      <div className="cal-nav">
        <button
          type="button"
          onClick={() => setOffset((o) => Math.max(0, o - 1))}
          disabled={offset === 0}
          aria-label="Vorige maand"
        >
          ←
        </button>
        <button
          type="button"
          onClick={() => setOffset((o) => o + 1)}
          aria-label="Volgende maand"
        >
          →
        </button>
      </div>

      <div className="cal-months">
        {months.map(({ year, month }) => {
          const lead = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
          const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

          return (
            <div className="cal-month" key={`${year}-${month}`}>
              <h4>{MONTHS[month]} {year}</h4>

              <div className="cal-grid">
                {DAYS.map((d) => (
                  <span className="cal-head" key={d}>{d}</span>
                ))}

                {Array.from({ length: lead }, (_, i) => (
                  <span key={`x${i}`} />
                ))}

                {Array.from({ length: count }, (_, i) => {
                  const day = iso(year, month, i + 1);

                  return (
                    <button
                      type="button"
                      key={day}
                      className={dayClass(day)}
                      disabled={disabled(day)}
                      onClick={() => pick(day)}
                      aria-label={day}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <p className="cal-legend">
        <span className="dot booked" /> Bezet · <span className="dot edge" /> Jouw selectie
      </p>
    </div>
  );
}