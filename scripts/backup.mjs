// © 2026 Haitham Hoballah. All rights reserved. See LICENSE.
// Copies the whole database to one file, also while people are working.
//   npm run backup [folder]      then keep the copy on another disk or computer
import {existsSync,mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
const from=process.env.TOTE_DB||join(homedir(),'Library/Application Support/tote/tote.sqlite');
if(!existsSync(from)){console.error('There is no database yet');process.exit(1)}
const folder=process.argv[2]||join(dirname(from),'backups'),to=join(folder,`company-${new Date().toISOString().slice(0,19).replaceAll(':','-')}.sqlite`);
mkdirSync(folder,{recursive:true,mode:0o700});
const db=new DatabaseSync(from,{readOnly:true});db.exec('PRAGMA busy_timeout=5000');db.prepare('VACUUM INTO ?').run(to);db.close();
const copy=new DatabaseSync(to,{readOnly:true}),{integrity_check}=copy.prepare('PRAGMA integrity_check').get();copy.close();
if(integrity_check!=='ok'){console.error('The copy is damaged: '+integrity_check);process.exit(1)}
console.log('Saved and checked: '+to);
