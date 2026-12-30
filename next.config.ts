import type {NextConfig} from 'next';
// PAGES=1 builds the pages alone, as plain files for the Python version. It leaves out app/api/route.ts, the only .ts file under app.
const pages=process.env.PAGES==='1';
const safe=[{key:'X-Frame-Options',value:'DENY'},{key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'no-referrer'}];
const config:NextConfig={poweredByHeader:false,turbopack:{root:process.cwd()},
 ...(pages?{output:'export',distDir:'ui-build',pageExtensions:['tsx']}:{headers:async()=>[{source:'/:path*',headers:safe}]})};
export default config;
