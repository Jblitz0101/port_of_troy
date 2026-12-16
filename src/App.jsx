import { useEffect } from 'react';
import { Routes, Route, Link, useLocation } from 'react-router-dom';

import Navbar from './components/Navbar';
import Footer from './components/Footer';

import Home from './pages/Home';
import Parks from './pages/Parks';
import ParkDetails from './pages/ParkDetails';
import Booking from './pages/Booking';
import Account from './pages/Account';
import Services from './pages/Services';
import AdminDashboard from './pages/AdminDashboard';
import ServiceBooking from './pages/servicebooking';

export default function App() {
  const location = useLocation();
  const isHome = location.pathname === '/';
const isWide = isHome || /^\/parken\/[^/]+$/.test(location.pathname);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

   return (
    <>
      <a className="skip" href="#main">Naar inhoud</a>

      <Navbar />

      <main className={isHome ? 'home-main' : 'wrap main'} id="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/parken" element={<Parks />} />
          <Route path="/parken/:id" element={<ParkDetails />} />
          <Route path="/reserveren" element={<Booking key={location.search} />} />
          <Route path="/account" element={<Account />} />
          <Route path="/services" element={<Services key={location.search} />} />
          <Route path="/services/reserveren/:id" element={<ServiceBooking />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route
            path="*"
            element={
              <>
                <h1>Pagina niet gevonden</h1>
                <Link to="/">Naar home</Link>
              </>
            }
          />
       </Routes>
      </main>

      <Footer />
    </>
  );
}