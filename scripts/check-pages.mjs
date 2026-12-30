// Uses the pages as people do, in both versions, and measures every screen at five widths, light and dark.
//   npm run build && npm run test:pages [folder for pictures]
// The parts run side by side, each with its own Chrome, server and database.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {crc32,deflateSync} from 'node:zlib';
import {browser} from './browser.mjs';
import {accounts,company,secret,start,stop} from './servers.mjs';

const PARTS=['react','python','entry','sales','buying','records','inquiries','ceo','designs'],part=process.env.PART,port=3500+PARTS.indexOf(part);
if(!part){
 const codes=await Promise.all(PARTS.map(name=>new Promise(done=>spawn(process.execPath,process.argv.slice(1),{stdio:'inherit',env:{...process.env,PART:name}}).on('exit',done))));process.exit(codes.some(Boolean)?1:0);
}
const pictures=process.argv[2],flow=JSON.parse(readFileSync(new URL('../lib/kinds.json',import.meta.url),'utf8')),roles=JSON.parse(readFileSync(new URL('../lib/permissions.json',import.meta.url),'utf8')).roles;
const WIDTHS=[390,768,1024,1280,1600];
const page=await browser(),has=text=>page.until(`document.body.innerText.includes(${JSON.stringify(text)})`,text);

/** Everything by hand, from an empty database through sales and purchasing to the accounts, then a cashier who may only do their own work. */
async function use(app){
 const at=`http://127.0.0.1:${app.port}/`,{click,fill}=page,key=secret(),second=secret(),sure=async text=>{await click(text);await click(text,"document.querySelector('dialog')")},value=label=>page.run(`[...document.querySelectorAll('.sf-label>span:first-child')].find(s=>s.textContent===${JSON.stringify(label)})?.closest('label,.sf-field').querySelector('input,select,textarea')?.value`),is=async(label,wanted)=>{await page.until(`[...document.querySelectorAll('.sf-label>span:first-child')].some(s=>s.textContent===${JSON.stringify(label)}&&s.closest('label,.sf-field').querySelector('input,select,textarea')?.value===${JSON.stringify(wanted)})`,`${label} = ${wanted}, not ${await value(label)}`)};
 await page.send('Network.clearBrowserCookies');await page.size(1280,900);await page.open(at);await has('Create company');
 for(const [label,text] of [['Company name','Trial company'],['Legal name','Trial company legal'],['Country','LB'],['Code of branch 1','hq'],['Name of branch 1','Main branch'],['Region of branch 1','North'],['Currency','USD'],['Fiscal year start','01/01'],...Object.entries(accounts).map(([key,code])=>[flow.accounts[key],code]),['Full name','Trial admin'],['User name','admin'],['Password',key],['Password again',key]])await fill(label,text);
 await click('Fill in the examples');await click('Create company');await has('Users and access');
 await click('Tax rates');await fill('Tax code','v1');await fill('Name','Trial tax');await fill('Start date of line 1','2020-01-01');await fill('Rate of line 1','11');await click('Create');await has('V1 Trial tax is saved');
 await click('Tax determination');await fill('Tax rule','local');await fill('Tax level','full');await fill('Tax','V1');await click('Create');await has('LOCAL/FULL is saved');
 await click('Customers');await fill('Customer code','c1');await fill('Name','Trial shop');await fill('Tax rule','LOCAL');await click('Create');await has('C1 Trial shop is saved');
 await click('Suppliers');await fill('Supplier code','s1');await fill('Name','Trial maker');await click('Create');await has('S1 Trial maker is saved');
 await click('Products');await fill('Product code','p1');await fill('Name','Trial thing');await fill('Category','FOOD');await fill('Unit','un');await fill('Box unit','ctn');await fill('Units per box','4');await fill('Tax level','full');await fill('Main branch','20');await fill('Price per unit (USD)','1,250.5');await fill('Purchase price per unit (USD)','823.47');await click('Create');await has('P1 Trial thing is saved');
 // Buy ten
 await click('Purchase requests');await fill('Product of line 1','P1');await fill('Quantity of line 1','10');await click('Create');await has('PRQHQ00000001 is created');
 await click('Order');await has('Purchase order: new');await fill('Supplier','S1');await is('Including tax','8,234.70');await click('Create');await has('PORHQ00000001 is created');
 await click('Receipt');await has('Purchase receipt: new');await click('Create');await has('RECHQ00000001 is created');
 await click('Invoice');await has('Purchase invoice: new');await click('Create');await has('PINHQ00000001 is created');await sure('Post');await has('PINHQ00000001 is posted');
 // Sell two, take one back
 await click('Quotes');await fill('Customer','C1');await fill('Product of line 1','P1');await fill('Quantity of line 1','٢');await fill('Discount of line 1','10');await is('Excluding tax','2,250.90');await is('Including tax','2,498.499');await click('Create');await has('QUOHQ00000001 is created');
 await fill('Reference','Changed');await click('Save');await has('QUOHQ00000001 is saved');
 await click('Order');await has('Order management: new');await click('Create');await has('ORDHQ00000001 is created');
 await click('Delivery');await has('Delivery: new');await click('Create');await has('DELHQ00000001 is created');await sure('Validation');await has('DELHQ00000001 is validated');
 await click('Invoice');await has('Sales invoice: new');await click('Create');await has('INVHQ00000001 is created');
 await click('Ask for a discount');await fill('Discount %','5');await fill('Reason','Late delivery');await click('Ask for approval');await has('The discount waits for approval');await sure('Refuse discount');await has('The discount is refused');await sure('Post');await has('INVHQ00000001 is posted');
 await click('DELHQ00000001');await has('Delivery DELHQ00000001');await click('Return');await has('Customer return management: new');await fill('Quantity of line 1','1');await fill('Reason of line 1','Broken');await click('Create');await has('RETHQ00000001 is created');
 await click('Credit memo');await has('Credit memo: new');await click('Create');await has('CRMHQ00000001 is created');await is('Including tax','1,249.2495');
 await click('ORDHQ00000001');await has('Order management ORDHQ00000001');await click('Payment');await has('Payment/Receipt: new');await is('BP amount','1,249.2495');await fill('BP amount','1,000');await click('Create');await has('PAYHQ00000001 is created');await sure('Delete');await has('PAYHQ00000001 is deleted');
 await click('Invoices');await has('Sales invoice INVHQ00000001');if(pictures)writeFileSync(join(pictures,app.port+'.pdf'),Buffer.from((await page.send('Page.printToPDF',{printBackground:true})).data,'base64'));
 // Look it up
 await click('Stock by product');await has('Trial thing');assert.ok(await page.run(`[...document.querySelectorAll('.sx-grid td')].some(c=>c.innerText==='9')`),'Ten in, two out, one back');
 await click('List of orders');await has('ORDHQ00000001');await click('ORDHQ00000001');await is('Status','Totally delivered');await click('Balance inquiry');await has('A150');
 await click('Journal entry');await has('Source document');await click('New');await fill('Description','By hand');await fill('Account of line 1','A100');await fill('Debit of line 1','5');await fill('Account of line 2','A300');await fill('Credit of line 2','4');await click('Create');await page.until(`!!document.querySelector('.cw-bad')`,'a refusal of an unbalanced journal');await fill('Credit of line 2','5');await click('Create');await has('ENTHQ00000001 is created');
 // A box and a sample in another currency, and a rate that only counts from its day on
 await click('Conversion rates');await fill('Currency','EUR');await fill('Start date of line 1','2020-01-01');await fill('Rate of line 1','2');await click('Create');await has('EUR Euro is saved');
 await click('Orders');await has('Order management ORDHQ00000001');await click('New');await has('Order management: new');await fill('Sold-to','C1');await fill('Currency','EUR');await is('Conversion rate','2.00');await fill('Product of line 1','P1');await fill('Unit of line 1','box');await fill('Quantity of line 1','1');await is('Excluding tax','2,501.00');await click('Add line');await fill('Product of line 2','P1');await page.tick('Line 2 is a sample');await fill('Quantity of line 2','1');await is('Excluding tax','2,501.00');await click('Create');await has('ORDHQ00000002 is created');
 await click('Conversion rates');await has('Currency EUR');await click('Add line');await fill('Start date of line 2',new Date().toLocaleDateString('sv-SE'));await fill('Rate of line 2','3');await click('Save');await has('EUR Euro is saved');await click('Orders');await is('Conversion rate','2.00');
 // The reports
 await click('Minimum stock');await has('To order');await click('CEO table');await has('Sales by month');await has('Market share');await click('Margins');await has('Margin %');await click('Invoices per day');await has('Today in Main branch');
 await click('Branch: All branches');await page.tick('Main branch (HQ)');await click('Done');await page.until(`!document.querySelector('.tp-panel')`);
 // Someone with less access
 await click('Users and access');await click('New');await fill('Name','Trial cashier');await fill('Login','cashier');await fill('Role','Cashier');await page.tick('Main branch (HQ)');await fill('Password',second);await fill('Password again',second);
 assert.equal(await page.run(`document.querySelector('[aria-label="Create customer returns"]').checked`),false);await click('Create');await has('Trial cashier is saved');
 await click('Sign out');await has('Remember me');await fill('Login','cashier');await fill('Password',second);await click('Sign in');await has('Customer payments');
 const menu=await page.run(`[...document.querySelectorAll('.tote-bookmarks button')].map(b=>b.innerText).join()`);assert.equal(menu,'Invoices per day,Orders,Invoices,List of orders,Order lines,List of invoices,Invoice lines,Customer payments,Customer statement,Customers');
 await click('Customers');await has('Trial shop');assert.equal(await page.run(`!!document.querySelector('.sx-rail [aria-label=New],.sx-rail [aria-label=Save]')`),false);
 await page.open(at+'?screen=USERS');await has('You are not authorised');await click('Open navigation menu');await has('Collapse all');assert.equal(await page.run(`document.querySelector('.sn-panel').innerText.includes('Users and access')`),false);
}

/** A plain PNG picture, much wider than high, as many logos are. */
function logo(width=900,height=200){
 const part=(kind,data)=>{const body=Buffer.concat([Buffer.from(kind),data]),size=Buffer.alloc(4),sum=Buffer.alloc(4);size.writeUInt32BE(data.length);sum.writeUInt32BE(crc32(body));return Buffer.concat([size,body,sum])},head=Buffer.alloc(13);
 head.writeUInt32BE(width);head.writeUInt32BE(height,4);head[8]=8;return 'data:image/png;base64,'+Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,13,10,26,10]),part('IHDR',head),part('IDAT',deflateSync(Buffer.alloc((width+1)*height))),part('IEND',Buffer.alloc(0))]).toString('base64');
}

/** What sticks out of its box, is cut off, or lies over something else. */
const measure=()=>{
 const seen=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.opacity!=='0'},name=e=>`${e.tagName.toLowerCase()}.${String(e.className?.baseVal??e.className).trim().replace(/\s+/g,'.')} "${(e.getAttribute('aria-label')||e.innerText||e.value||'').slice(0,40).replace(/\n/g,' ')}"`,out=[];
 if(document.documentElement.scrollWidth>innerWidth)out.push(`page is ${document.documentElement.scrollWidth} wide`);
 const scrolls=e=>{for(let p=e.parentElement;p&&!p.matches('.sf-section,.sx-page,.tote-profile-row,.sn-panel,dialog');p=p.parentElement)if(/auto|scroll/.test(getComputedStyle(p).overflowX))return true;return false};
 for(const box of document.querySelectorAll('.cw-door,.cw-door form,.ceo-top,.ceo-filters,.ceo-card,.ceo-card>header,.ceo-tabs,.ceo-switch,.ceo-designs,.ceo-sheet,.cd,.cd-figures>div,.cd-tabs,.cd-tabs button,.ct-row,.ct-tile,.tp-button,.tp-panel,.ta-panel,.ta-toasts>div,.il-head,.sf-section,.sx-title,.sx-crumbs,.sf-message,.tote-profile-row,.sn-panel,.sf-box,.sx-pill,dialog,.sf-field')){if(!seen(box))continue;const b=box.getBoundingClientRect();if(b.right>innerWidth+1&&!scrolls(box)&&!box.closest('.tote-bookmarks'))out.push(`${name(box)} passes the window`);
  for(const e of box.querySelectorAll('*')){if(!seen(e)||scrolls(e)||e.closest('.ta-panel,.ta-toasts')&&!box.closest('.ta-panel,.ta-toasts')||e.closest('svg')&&e.tagName!=='svg'||e.closest('.sp-crumb-menu'))continue;const r=e.getBoundingClientRect(),fixed=getComputedStyle(e).position==='absolute'&&getComputedStyle(e).opacity==='0';if(!fixed&&(r.right>b.right+3||r.left<b.left-3||(!box.matches('.sn-panel,.sf-field')&&r.bottom>b.bottom+3)))out.push(`${name(e)} sticks out of ${name(box)}`)}}
 for(const e of document.querySelectorAll('.ct svg')){const b=e.getBoundingClientRect();for(const t of e.querySelectorAll('text,circle,rect,path')){const r=t.getBoundingClientRect();if(r.width&&(r.right>b.right+3||r.left<b.left-3||r.bottom>b.bottom+3||r.top<b.top-3))out.push(`${t.tagName} "${t.textContent}" sticks out of its picture`)}const words=[...e.querySelectorAll('text')].map(t=>[t,t.getBoundingClientRect()]).filter(([,r])=>r.width);for(let i=0;i<words.length;i++)for(let j=i+1;j<words.length;j++){const [,p]=words[i],[,q]=words[j];if(Math.min(p.right,q.right)-Math.max(p.left,q.left)>2&&Math.min(p.bottom,q.bottom)-Math.max(p.top,q.top)>5)out.push(`words "${words[i][0].textContent}" lie over "${words[j][0].textContent}"`)}}
 for(const e of document.querySelectorAll('.cw-help,.cw-note,.sf-message span,.cw-tick label,.tote-information-message pre'))if(seen(e)&&e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline')out.push(`${name(e)} has text past its edge`);
 for(const e of document.querySelectorAll('.application *,.ceo-sheet *,.tp-panel *')){if(!seen(e)||!e.childNodes.length||![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;const s=getComputedStyle(e);if(e.scrollWidth>e.clientWidth+1&&/hidden|clip/.test(s.overflowX)&&!(s.textOverflow==='ellipsis'&&(e.closest('[title]'))))out.push(`${name(e)} is cut off`)}
 const controls=[...document.querySelectorAll('.sx-title button,.sx-title h1,.tote-profile-row>*,.sf-section input:not([type=file]),.sf-section select,.sf-section .sx-pill,.sf-label,.cw-help,.cw-door form,.cw-door>img')].filter(e=>seen(e)&&!scrolls(e));
 for(let i=0;i<controls.length;i++)for(let j=i+1;j<controls.length;j++){const a=controls[i],b=controls[j];if(a.contains(b)||b.contains(a))continue;const p=a.getBoundingClientRect(),q=b.getBoundingClientRect();if(Math.min(p.right,q.right)-Math.max(p.left,q.left)>2&&Math.min(p.bottom,q.bottom)-Math.max(p.top,q.top)>2)out.push(`${name(a)} lies over ${name(b)}`)}
 return [...new Set(out)];
};

/** Thirty months of invented sales in three branches, then every way the CEO table can be looked at. */
async function ceo(app){
 const at=`http://127.0.0.1:${app.port}/`,key=secret(),ok=async(action,rest)=>{const {status,body}=await app.send(action,rest);assert.equal(status,200,JSON.stringify(body));return body},found=[];let looked=0;
 const look=async(name,list=WIDTHS)=>{for(const width of list)for(const dark of [false,true]){await page.size(width,900,dark);await page.run('new Promise(done=>setTimeout(done,60))');looked++;for(const fault of await page.run(`(${measure})()`))found.push(`${name} at ${width}: ${fault}`);if(pictures&&!dark)await page.picture(join(pictures,`${name}-${width}.png`))}};
 await page.send('Network.clearBrowserCookies');
 await ok('setup',{company:company({name:'Distribution Trial Ltd',currency:'NGN',country:'NG',site:'LAG',siteName:'Lagos'}),sites:[{code:'LAG',name:'Lagos',region:'Lagos'},{code:'ABJ',name:'Abuja',region:'Abuja'},{code:'PHC',name:'Port Harcourt',region:'PHC'}],categories:[['RICE','Rice and grains','Grocery'],['OIL','Cooking oil','Grocery'],['DRINK','Drinks','Grocery'],['SKIN','Skin care','Non-Grocery'],['HAIR','Hair care','Non-Grocery']].map(([code,name,group])=>({code,name,group})),administrator:{name:'Trial admin',username:'admin',password:key}});
 const brands=['Amber','Birch','Cedar','Delta','Ember','Fern','Grove','Haven','Iris','Juniper'],cats=['RICE','OIL','DRINK','SKIN','HAIR'];for(const name of brands)await ok('brands.save',{record:{code:name.toUpperCase(),name,subBrands:[name+' Gold',name+' Lite'],active:true},isNew:true});
 const items=Array.from({length:36},(_,i)=>({code:'IT'+String(i+1).padStart(2,'0'),name:`${brands[i%10]} ${['Classic','Family','Premium'][i%3]} ${['250 g','500 g','1 kg','5 kg'][i%4]}`,category:cats[i%5],brand:brands[i%10].toUpperCase(),subBrand:brands[i%10]+(i%2?' Gold':' Lite'),unit:'PCS',boxUnit:'CTN',boxSize:'12',boxPrice:'',price:String(900+i*170),purchasePrice:String(700+i*120),taxLevel:'',stock:false,expiry:false,negative:false,minimums:{},active:true}));for(const record of items)await ok('products.save',{record,isNew:true});
 for(const code of ['SHOP1','SHOP2','SHOP3'])await ok('customers.save',{record:{code,name:`Trial ${code}`,phone:'',email:'',address:'',taxNumber:'',taxRule:'',active:true},isNew:true});
 const now=new Date();for(let back=29;back>=0;back--){const date=new Date(now.getFullYear(),now.getMonth()-back,1,12).toLocaleDateString('sv-SE');await Promise.all(['LAG','ABJ','PHC'].map(async(site,s)=>{const lines=items.filter((_,i)=>(i*7+back+s)%4).map((item,i)=>({product:item.code,quantity:String(Math.round((60-back+i*3%17)*(3-s)*(1+.4*Math.sin(back/2+i)))+5),grossPrice:item.price})),order=(await ok('create',{kind:'order',site,date,party:'SHOP'+(back%3+1),category:'Direct invoicing',lines})).document;await ok('create',{kind:'invoice',date,order:order.number})}))}
 await page.size(1280,900);await page.open(at);await page.cookie(at,app.cookie);await page.open(at+'?screen=CEO');await has('Market share');
 const press=(card,text)=>page.run(`[...document.querySelectorAll('.ceo-${card} button')].find(b=>b.innerText.trim()===${JSON.stringify(text)}).click()`),region=card=>page.run(`document.querySelector('.ceo-${card}').scrollIntoView()`);
 if(part==='designs')for(const design of ['Rows','Columns','Lines','Blocks','Ring','Tiles','Growth map','Map','Race','River','Month heat','Flow','Orbits']){await page.size(1280,900);await press('region','Design');await region('region');if(design==='Rows')await look('ceo-designs');await press('region',design);if(design!=='Map'){await press('region','Design');await page.run(`[...document.querySelectorAll('.ceo-designs>.ct-more')][0].click()`)}await region('region');await look('ceo-'+design.toLowerCase().replace(' ','-'))}
 if(part==='designs'){if(found.length){console.log([...new Set(found)].slice(0,60).join('\n'));throw new Error(`${found.length} faults`)}return looked}
 await look('ceo');await page.size(1280,900);
 for(const by of ['Region','Product']){await press('months',by);await region('months');await look('ceo-months-'+by)}await press('months','Total');await press('item','Both');await region('item');await look('ceo-top');
 await press('table','Table');await region('table');await look('ceo-table');await page.size(1600,900);await press('table','Market share');await page.click('Each month');await region('table');await look('ceo-each-month');await page.click('Each month');await page.click('Side by side');await look('ceo-side');await page.click('Side by side');
 // The filters narrow each other, a press ticks one, and the drill-down goes on to the invoice
 const sum=()=>page.run(`document.querySelector('.ceo-table .ceo-said').innerText`);await page.size(1280,900);const everything=await sum();await page.run(`document.querySelector('.ceo-filters').scrollIntoView()`);await page.click('Group: All groups');await page.until(`!!document.querySelector('.tp-panel')`);await look('ceo-pick');await page.size(1280,900);await page.tick('Non-Grocery');await page.click('Done');await page.until(`document.querySelector('.ceo-table .ceo-said').innerText.startsWith('Group: Non-Grocery')`,'the group in the table');assert.notEqual(await sum(),everything);
 assert.deepEqual(await page.run(`[...document.querySelectorAll('.ceo-category .ct-row span')].map(s=>s.innerText).sort().join()`),'Hair care,Skin care');
 await page.run(`document.querySelector('.ceo-region .ct-open').click()`);await has('Use as filter');await page.until(`!!document.querySelector('.ceo-sheet .sx-grid td')`,'the drill-down');await look('ceo-drill');await page.size(1280,900);
 const calm=`!document.querySelector('.ceo-sheet .cd-busy')&&!!document.querySelector('.ceo-sheet .sx-grid td')`;await page.run(`document.querySelector('.ceo-sheet .sx-grid td button').click()`);await page.until(`document.querySelectorAll('.cd-trail li').length===2`);await page.until(calm);
 for(const tab of ['Over time','Customer','Invoice lines']){await page.run(`[...document.querySelectorAll('.cd-tabs button')].find(b=>b.innerText===${JSON.stringify(tab)}).click()`);await page.until(`[...document.querySelectorAll('.cd-tabs button')].find(b=>b.innerText===${JSON.stringify(tab)}).ariaSelected==='true'&&`+calm);await look('ceo-drill-'+tab.replace(' ','-'))}
 await page.size(1280,900);await page.run(`document.querySelector('.ceo-sheet td button').click()`);await has('Sales invoice I');await page.run('history.back()');await has('Use as filter');await page.click('Back');await page.click('Close');await page.until(`!document.querySelector('.ceo-sheet')&&document.querySelector('.ceo-table .ceo-said').innerText.startsWith('Group: Non-Grocery')`,'the first filters again');await page.click('Clear filters');await page.until(`document.querySelector('.ceo-table .ceo-said').innerText.startsWith('Everything')`);assert.equal(await sum(),everything);
 if(found.length){console.log([...new Set(found)].slice(0,60).join('\n'));throw new Error(`${found.length} faults`)}
 return looked;
}

async function widths(app){
 const at=`http://127.0.0.1:${app.port}/`,key=secret(),long='A very long name that goes on and on with Averyveryverylongwordwithoutanyspaces',ok=async(action,rest)=>{const {status,body}=await app.send(action,rest);assert.equal(status,200,JSON.stringify(body));return body},found=[];let looked=0;
 async function look(name,ready){for(const width of WIDTHS)for(const dark of [false,true]){await page.size(width,900,dark);await page.run('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))');if(ready)await ready();looked++;for(const fault of await page.run(`(${measure})()`))found.push(`${name} at ${width}: ${fault}`);if(pictures&&!dark)await page.picture(join(pictures,`${name}-${width}.png`))}}
 await page.send('Network.clearBrowserCookies');await page.open(at);await has('Create company');if(part==='entry')await look('setup');
 const wide=letter=>letter+'WWWW',W=letter=>letter.repeat(20),letters='QODRICPABEFGHJKLM';
 await ok('setup',{company:company({logo:logo(),name:long.slice(0,80),legalName:long,siteName:long.slice(0,80),expiryDays:'3650',address:long,email:'a.very.long.address@averyveryverylongdomainname.example.com',phone:'+000 000 000 000 000 000 000',country:'GS',currency:'BAM',site:'WWWWW',prefixes:Object.fromEntries([...Object.keys(flow.kinds),'entry'].map((key,i)=>[key,wide(letters[i])])),...Object.fromEntries(Object.keys(accounts).map((key,i)=>[key,W(letters[i])]))}),sites:[{code:'WWWWW',name:long.slice(0,80),region:long.slice(0,40)},{code:'MMMMM',name:'Abuja',region:'Abuja'}],categories:[{code:W('G'),name:long.slice(0,80),group:'Non-Grocery'}],administrator:{name:long.slice(0,80),username:'administrator.with.a.long.name',password:key}});
 await page.open(at);await has('Sign in');if(part==='entry')await look('signin');await page.cookie(at,app.cookie);
 await ok('taxes.save',{record:{code:W('V'),name:long.slice(0,80),active:true,rates:[{from:'2020-01-01',rate:'12.3456'}]},isNew:true});await ok('rules.save',{record:{rule:W('R'),level:W('L'),tax:W('V'),active:true},isNew:true});
 const party={name:long.slice(0,80),phone:'1'.repeat(40),email:'',address:long,taxNumber:'T'.repeat(40),taxRule:W('R'),active:true},code=W('P');await ok('customers.save',{record:{code:W('C'),...party},isNew:true});await ok('suppliers.save',{record:{code:W('S'),...party},isNew:true});
 await ok('brands.save',{record:{code:W('B'),name:long.slice(0,80),subBrands:[long.slice(0,80),'Second'],active:true},isNew:true});const kind={category:W('G'),brand:W('B'),subBrand:long.slice(0,80),boxUnit:'MMMMMMMMMM',boxSize:'9999',boxPrice:'99999999.9999',minimums:{MMMMM:'9999999.5'}};await ok('currencies.save',{record:{code:'EUR',name:'Euro',active:true,rates:[{from:'2020-01-01',rate:'1234.5678'}]},isNew:true});
 await ok('products.save',{record:{code,...kind,name:long.slice(0,80),unit:'WWWWWWWWWW',price:'9999999.9999',purchasePrice:'9999999.9999',taxLevel:W('L'),stock:true,expiry:false,negative:true,active:true},isNew:true});await ok('products.save',{record:{code:W('E'),...kind,name:long.slice(0,80),unit:'WWWWWWWWWW',price:'99.5',purchasePrice:'50',taxLevel:'',stock:true,expiry:true,negative:false,active:true},isNew:true});await ok('users.save',{user:{username:'warehouse.person',name:long.slice(0,80),role:'Warehouse',permissions:roles.Warehouse,sites:['WWWWW'],active:true,password:key}});
 const make=async(kind,rest)=>made[kind]=(await ok('create',{kind,...rest})).document,made={},line={product:code,quantity:'99999.5',grossPrice:'9999999.9999',discount:'0.1234'},lines=[line,line,{...line,sample:true}],few=[{line:1,quantity:'99999.4'}],post=async(...kinds)=>{for(const kind of kinds)await ok('post',{kind,number:made[kind].number})},reference='R'.repeat(60),open=async(name,query,text,then)=>{await page.size(1280,900);await page.open(at+query);await has(text);if(then)await then();await look(name)};
 const reason=long.slice(0,100),codes={quote:'QUOTES',order:'ORDERS',delivery:'DELIVERIES',return:'RETURNS',invoice:'INVOICES',credit:'CREDITS',payment:'PAYMENTS',request:'REQUESTS',porder:'PURCHASE_ORDERS',receipt:'RECEIPTS',preturn:'PURCHASE_RETURNS',pinvoice:'PURCHASE_INVOICES',pcredit:'PURCHASE_CREDITS',ppayment:'SUPPLIER_PAYMENTS',stockin:'STOCK_IN',stockout:'STOCK_OUT'};
 if(part!=='buying'){
  await make('quote',{party:W('C'),reference,lines});await make('order',{first:made.quote.number,reference,category:'Normal'});await make('delivery',{order:made.order.number,reference,lines:few});await ok('validate',{number:made.delivery.number});await make('invoice',{move:made.delivery.number,reference});await ok('discount.ask',{number:made.invoice.number,percent:'12.3456',reason:long});if(part==='sales'){await open('invoice-asked','?screen=INVOICES','Approve discount');await page.run(`document.querySelector('.ta>button').click()`);await has('What happened');await look('alerts')}await ok('discount.decide',{number:made.invoice.number,approve:true,note:long});
  await make('return',{move:made.delivery.number,lines:[{line:1,quantity:'1.2345',reason}]});await make('credit',{back:made.return.number,reference});await make('payment',{order:made.order.number,amount:'123456789012.1234',reference});await post('invoice','credit','payment');
  made.from={delivery:made.order.number,return:made.delivery.number,credit:made.invoice.number,payment:made.order.number};
  const direct=(await ok('products.save',{record:{code:W('D'),...kind,name:long.slice(0,80),unit:'WWWWWWWWWW',price:'9999999.9999',purchasePrice:'',taxLevel:'',stock:false,negative:false,active:true},isNew:true})).record.code;made.from.invoice=(await ok('create',{kind:'order',party:W('C'),category:'Direct invoicing',lines:[{...line,product:direct}]})).document.number;made.from.order=(await ok('create',{kind:'quote',party:W('C'),lines})).document.number;
 }
 if(part!=='sales'){
  await make('request',{reference,lines:lines.map(({product,quantity})=>({product,quantity}))});await make('porder',{first:made.request.number,party:W('S'),reference,lines});await make('receipt',{order:made.porder.number,reference,lines:few});await make('pinvoice',{move:made.receipt.number,reference});
  await make('preturn',{move:made.receipt.number,lines:[{line:1,quantity:'1.2345',reason}]});await make('pcredit',{back:made.preturn.number,reference});await make('ppayment',{order:made.porder.number,amount:'123456789012.1234',reference});await post('pinvoice','pcredit','ppayment');
  await make('stockin',{description:long,lines:[...lines.map(({product,quantity})=>({product,quantity})),{product:W('E'),quantity:'5',lot:'L'.repeat(30),expiry:'2031-12-31'}]});await make('stockout',{description:long,lines:[...lines.map(({product,quantity})=>({product,quantity})),{product:W('E'),quantity:'2'}]});
  if(part==='buying')made.from={porder:(await ok('create',{kind:'request',lines:[{product:code,quantity:'99999.5'}]})).document.number,receipt:made.porder.number,preturn:made.receipt.number,pcredit:made.pinvoice.number,ppayment:made.porder.number,pinvoice:(await ok('create',{kind:'receipt',order:made.porder.number,lines:[{line:2,quantity:'99999.4'}]})).document.number};
 }
 if(part==='sales'||part==='buying'){
  for(const [kind,row] of Object.entries(made).filter(([kind])=>kind!=='from')){
   await open(kind,`?screen=${codes[kind]}&number=${row.number}`,kind.endsWith('payment')?'BP amount':'Made by');
   await open(kind+'-new',`?screen=${codes[kind]}&new=1&from=${made.from[kind]||''}`,'Given when it is created',async()=>{if(/quote|request|stock/.test(kind)){await page.fill('Product of line 1',code);await page.fill('Quantity of line 1','99999.5');await page.click('Add line')}})}
  // The list of records opens over the page on a phone
  await page.size(390,900);await page.open(`${at}?screen=${codes[part==='sales'?'order':'porder']}`);await has('Made by');await page.click('Show sidebar');await page.until(`!!document.querySelector('.tote-sidebar-heading')`);for(const fault of await page.run(`(${measure})()`))found.push(`list at 390: ${fault}`);looked++;if(pictures)await page.picture(join(pictures,part+'-list-390.png'));
  // A question before something that cannot be undone
  await page.size(1280,900);await page.open(`${at}?screen=${codes[part==='sales'?'quote':'request']}`);await page.click('Delete');await has('cannot be undone');await look(part+'-question');
 }
 if(part==='records'){
  for(const [name,screen] of [['customers','CUSTOMERS'],['suppliers','SUPPLIERS'],['products','PRODUCTS'],['taxes','TAXES'],['rules','TAX_RULES'],['accounts','ACCOUNTS'],['categories','CATEGORIES'],['brands','BRANDS'],['currencies','CURRENCIES'],['branches','BRANCHES']]){await open(name,'?screen='+screen,'Active');await open(name+'-new',`?screen=${screen}&new=1`,': new')}
  await open('journal','?screen=JOURNAL','Source document');await open('journal-new','?screen=JOURNAL&new=1','Total credit',async()=>{await page.fill('Account of line 1',W('Q'));await page.fill('Debit of line 1','123456789012.1234')});
  await open('item-list','?screen=ITEM_LIST','Units per box'.slice(0,3));
  await open('company','?screen=COMPANY','Number prefixes');await open('users','?screen=USERS','an do everything');await open('user','?screen=USERS&number=warehouse.person','Tick what');await open('user-new','?screen=USERS&new=1','User: new');await open('password','?screen=PASSWORD','Current password');
 }
 if(part==='inquiries')for(const screen of ['ORDER_LIST','ORDER_LINES','RETURN_LIST','RETURN_LINES','DELIVERY_LIST','INVOICE_LIST','INVOICE_LINES','PURCHASE_ORDER_LIST','PURCHASE_ORDER_LINES','RECEIPT_LIST','STOCK','MOVEMENTS','ACCOUNT_INQUIRY','BALANCES','PARTY_BALANCES','EXPIRY','MINIMUM','SPEED','DAILY','ACTIVITY','DISCOUNTS'])await open(screen,'?screen='+screen,'Result',()=>page.until(`!!document.querySelector('.sx-grid td')`,'rows'));
 if(part==='inquiries'){await open('statement','?screen=STATEMENT','Choose a customer',async()=>{await page.fill('Customer',W('C'));await page.click('Search');await page.until(`!!document.querySelector('.sx-grid td')`)});await open('margins','?screen=MARGINS','Margin %');for(const by of ['Item','Customer','Invoice lines']){await page.click(by,`document.querySelector('.cd-tabs')`);await page.until(`!document.querySelector('.cd-busy')&&!!document.querySelector('.cd .sx-grid td')`);await look('margins-'+by)}await open('ceo-long','?screen=CEO','Market share');await page.click('Table',`document.querySelector('.ceo-table')`);await look('ceo-long-table')}
 if(part==='entry'){
  await open('home','','Common data');
  await open('refused','?screen=NONE','You are not authorised');
  // The menu closes and opens again at a phone's width, where it is drawn another way
  for(const width of WIDTHS){await page.size(width,900);await page.open(at);await page.click('Open navigation menu');await page.until(`!!document.querySelector('.sn-panel,.tote-phone-nav')`);for(const fault of await page.run(`(${measure})()`))found.push(`menu at ${width}: ${fault}`);if(pictures)await page.picture(join(pictures,`menu-${width}.png`));looked++}
  // The measuring itself: a box made too wide, one pushed over another and cut text must all be found.
  await page.open(at);await has('Common data');for(const [style,wanted] of [['width:3000px','sticks out'],['margin-top:-30px;position:relative','lies over'],['width:20px;overflow:hidden;white-space:nowrap','cut off']]){const seen=await page.run(`(()=>{const e=document.createElement('b');e.className='sx-pill';e.style='display:block;'+${JSON.stringify(style)};e.textContent='A fault made on purpose';const s=document.querySelector('.sf-section');if(${JSON.stringify(wanted)}==='lies over'){const f=e.cloneNode(true);f.style='display:block';s.append(f)}s.append(e);const r=(${measure})();s.querySelectorAll('.sx-pill').forEach(x=>x.remove());return r})()`);assert.ok(seen.some(fault=>fault.includes(wanted)),`The measuring misses: ${wanted}`)}
 }
 if(found.length){console.log(found.slice(0,60).join('\n'));throw new Error(`${found.length} faults`)}
 return looked;
}

try{
 if(part==='react'||part==='python'){await use(await start(part,port,part));console.log(`PASS: ${part}: company, buying, selling, a return and the accounts by hand, and a cashier with less access`)}
 else console.log(`PASS: ${part}: ${await (part==='ceo'||part==='designs'?ceo:widths)(await start(port%2?'python':'react',port,part))} views at ${WIDTHS.join(', ')} px, light and dark, nothing outside its box`);
 assert.deepEqual(page.problems.filter(text=>!/401|400|403/.test(text)),[]);
}finally{page.close();stop()}
