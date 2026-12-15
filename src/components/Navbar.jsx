import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';

export default function Navbar({ overlay = false }) {
  const [open, setOpen] = useState(false);

  return (
    <header className={overlay ? 'overlay' : ''}>
      <div className="wrap nav">
        <Link className="brand" to="/" onClick={() => setOpen(false)}>
          PORT <small>OF</small> TROY
          <span>BIJZONDER BUITEN ZIJN</span>
        </Link>

        <button
          className="menu"
          aria-expanded={open}
          aria-controls="navigation"
          onClick={() => setOpen(!open)}
        >
          Menu
        </button>

        <nav
          id="navigation"
          className={open ? 'open' : ''}
          aria-label="Hoofdnavigatie"
          onClick={() => setOpen(false)}
        >
          <NavLink to="/parken">Parken</NavLink>
          <Link to="/parken">Accommodaties</Link>
          <Link to="/services?category=activity">Activiteiten</Link>
          <NavLink to="/services">Services</NavLink>
          <NavLink to="/account">Mijn account</NavLink>
        </nav>

        <span className="language">🌐 NL</span>
        <Link className="button nav-cta" to="/parken">Boek nu</Link>
      </div>
    </header>
  );
}