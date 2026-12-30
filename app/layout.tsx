import type {Metadata,Viewport} from 'next';
import './base.css';
export const metadata:Metadata={title:'Tote',description:'Quotes, orders, deliveries, payments and invoices'};
export const viewport:Viewport={colorScheme:'light'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
