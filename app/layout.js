import './globals.css';
export const metadata = { title: 'AMITSUSHMALDA' };
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#6d287c' };
export default function Layout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
