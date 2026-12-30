// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Builds both versions under one number. Pages that are open compare theirs with it, and offer to load the update.
import {spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
const root=new URL('..',import.meta.url).pathname,TOTE_BUILD=Date.now().toString(36);
for(const more of [{PAGES:'1'},{PAGES:''}]){const {status}=spawnSync(process.execPath,['node_modules/next/dist/bin/next','build'],{cwd:root,stdio:'inherit',env:{...process.env,...more,TOTE_BUILD}});if(status)process.exit(status);if(more.PAGES)writeFileSync(root+'ui-build/build.txt',TOTE_BUILD)}
