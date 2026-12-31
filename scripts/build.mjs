// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Builds both versions under one number. Pages that are open compare theirs with it, and offer to load the update.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
const root=new URL('..',import.meta.url).pathname,TOTE_BUILD=Date.now().toString(36);
/** The scripts written in the pages themselves, by their digest. The browser runs these and the app's own files, and nothing else. */
function seal(pages,to){const found=new Set();for(const name of readdirSync(root+pages))if(name.endsWith('.html'))for(const [,script] of readFileSync(root+pages+name,'utf8').matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g))found.add(`'sha256-${createHash('sha256').update(script).digest('base64')}'`);writeFileSync(root+to,[...found].join(' '))}
for(const more of [{PAGES:'1'},{PAGES:''}]){const {status}=spawnSync(process.execPath,['node_modules/next/dist/bin/next','build'],{cwd:root,stdio:'inherit',env:{...process.env,...more,TOTE_BUILD}});if(status)process.exit(status);if(more.PAGES){writeFileSync(root+'ui-build/build.txt',TOTE_BUILD);seal('ui-build/','ui-build/scripts.txt')}else seal('.next/server/app/','.next/scripts.txt')}
