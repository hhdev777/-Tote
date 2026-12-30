// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
import type {Metadata,Viewport} from 'next';
import legal from '../lib/legal.json';
import './base.css';
export const metadata:Metadata={title:'Tote',description:'Quotes, orders, deliveries, payments and invoices',authors:[{name:legal.owner}],robots:{index:false,follow:false,noarchive:true},other:{copyright:legal.short}};
export const viewport:Viewport={colorScheme:'light'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
