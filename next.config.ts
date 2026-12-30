// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
import type {NextConfig} from 'next';
// PAGES=1 builds the pages alone, as plain files for the Python version. It leaves out app/api/route.ts, the only .ts file under app.
const pages=process.env.PAGES==='1';
const safe=[{key:'X-Frame-Options',value:'DENY'},{key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'no-referrer'},
 // No other site may show these pages, load from them or be sent what is typed in them, and search engines keep no copy
 {key:'Content-Security-Policy',value:"frame-ancestors 'none'; base-uri 'none'; object-src 'none'; connect-src 'self'; form-action 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org https://server.arcgisonline.com"},{key:'Cross-Origin-Resource-Policy',value:'same-origin'},{key:'Cross-Origin-Opener-Policy',value:'same-origin'},
 {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'},{key:'X-Robots-Tag',value:'noindex, nofollow, noarchive, noai, noimageai'}];
const config:NextConfig={env:{BUILD:process.env.TOTE_BUILD||'dev'},poweredByHeader:false,productionBrowserSourceMaps:false,turbopack:{root:process.cwd()},
 ...(pages?{output:'export',distDir:'ui-build',pageExtensions:['tsx']}:{headers:async()=>[{source:'/:path*',headers:safe}]})};
export default config;
