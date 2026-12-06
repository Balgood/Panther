// Panther public spot-market frontend. Demo portfolio only; no exchange orders.
const $ = id => document.getElementById(id);
const toast = $('toast');
let toastTimer;
function notify(message){toast.textContent=message;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),2800);}

const API='https://data-api.binance.vision/api/v3';
const WS='wss://data-stream.binance.vision:443/stream?streams=';
let symbol='BTCUSDT', interval='15m', candles=[], socket=null, reconnectTimer=null, lastSocketMessageAt=0, lastPrice=0, dayStats={};
const leverage=$('leverage'), sizeInput=$('sizeInput');
let demoBalance=10000, demoPositions=[], demoActivity=[], nextPositionId=1;
const DEMO_STORAGE_KEY='panther-demo-account-v1';
function saveDemoState(){
  try{
    localStorage.setItem(DEMO_STORAGE_KEY,JSON.stringify({
      balance:demoBalance,positions:demoPositions,activity:demoActivity.map(x=>({...x,time:x.time instanceof Date?x.time.toISOString():x.time})),nextPositionId
    }));
  }catch(error){console.warn('Could not save demo account locally',error);}
}
function loadDemoState(){
  try{
    const raw=localStorage.getItem(DEMO_STORAGE_KEY);if(!raw)return;
    const data=JSON.parse(raw);
    if(!data||!Number.isFinite(data.balance)||data.balance<0||!Array.isArray(data.positions)||!Array.isArray(data.activity))return;
    demoBalance=data.balance;
    demoPositions=data.positions.filter(p=>p&&Number.isInteger(p.id)&&typeof p.symbol==='string'&&['long','short'].includes(p.side)&&[p.notional,p.leverage,p.entry,p.margin].every(v=>Number.isFinite(v)&&v>0)).map(p=>({...p,lastMark:Number.isFinite(p.lastMark)&&p.lastMark>0?p.lastMark:p.entry}));
    demoActivity=data.activity.filter(x=>x&&typeof x.label==='string'&&typeof x.detail==='string').slice(0,30).map(x=>({...x,time:new Date(x.time)})).filter(x=>!Number.isNaN(x.time.getTime()));
    nextPositionId=Math.max(Number.isInteger(data.nextPositionId)?data.nextPositionId:1,...demoPositions.map(p=>p.id+1));
  }catch(error){console.warn('Could not restore demo account',error);}
}
loadDemoState();
const number=(v,d=2)=>Number(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const price=(v)=>{v=Number(v);return '$'+v.toLocaleString('en-US',{minimumFractionDigits:v<1?4:2,maximumFractionDigits:v<1?6:2});};
const base=()=>symbol.replace('USDT','');

const WATCHLIST_KEY='panther-watchlist-v1';
const watchlistPrices={};
let watchlistSymbols=['BTCUSDT','ETHUSDT','SOLUSDT'];
try{
  const saved=JSON.parse(localStorage.getItem(WATCHLIST_KEY)||'null');
  if(Array.isArray(saved))watchlistSymbols=saved.filter(x=>['BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT'].includes(x));
}catch(error){console.warn('Could not restore watchlist',error);}
const watchlistNames={BTCUSDT:'Bitcoin',ETHUSDT:'Ethereum',SOLUSDT:'Solana',BNBUSDT:'BNB'};
function renderWatchlist(){
  const grid=$('watchlistGrid');if(!grid)return;
  $('watchlistCount').textContent=watchlistSymbols.length+' FAVORITE'+(watchlistSymbols.length===1?'':'S');
  if(!watchlistSymbols.length){
    grid.innerHTML='<div class="watchlist-empty">No favorites yet. Use the ☆ button on a market below to add it.</div>';
    return;
  }
  grid.innerHTML=watchlistSymbols.map(pair=>{
    const item=watchlistPrices[pair]||{},change=Number(item.change||0),hasPrice=Number(item.price)>0;
    return '<article class="watch-card" data-watch-pair="'+pair+'"><div class="watch-card-top"><span class="watch-symbol">'+pair.replace('USDT','')+'<small>/ USDT</small></span><button class="watch-star active" data-watch-toggle="'+pair+'" aria-label="Remove '+pair.replace('USDT','')+' from favorites" title="Remove favorite">★</button></div><div class="watch-name">'+watchlistNames[pair]+'</div><strong class="watch-price">'+(hasPrice?price(item.price):'Waiting for feed…')+'</strong><div class="watch-change '+(change>=0?'up':'down')+'">'+(hasPrice?(change>=0?'+':'')+number(change,2)+'% · 24H':'Connecting to Binance…')+'</div><button class="watch-open" data-watch-open="'+pair+'">View market <span>↗</span></button></article>';
  }).join('');
}
function updateWatchlistTicker(t){
  if(!['BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT'].includes(t.symbol))return;
  watchlistPrices[t.symbol]={price:Number(t.lastPrice),change:Number(t.priceChangePercent||0)};
  renderWatchlist();
}

const ALERTS_KEY='panther-price-alerts-v1';
let priceAlerts=[];
try{
  const savedAlerts=JSON.parse(localStorage.getItem(ALERTS_KEY)||'[]');
  if(Array.isArray(savedAlerts))priceAlerts=savedAlerts.filter(a=>a&&Number.isInteger(a.id)&&['BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT'].includes(a.symbol)&&['above','below'].includes(a.direction)&&Number.isFinite(a.target)&&a.target>0).slice(0,50);
}catch(error){console.warn('Could not restore price alerts',error);}
function savePriceAlerts(){
  try{localStorage.setItem(ALERTS_KEY,JSON.stringify(priceAlerts));}
  catch(error){console.warn('Could not save price alerts',error);}
}
function renderPriceAlerts(){
  const list=$('alertList');if(!list)return;
  $('alertCount').textContent=priceAlerts.filter(a=>!a.triggered).length+' ACTIVE';
  const clearButton=$('clearTriggeredAlerts');
  if(clearButton)clearButton.disabled=!priceAlerts.some(a=>a.triggered);
  if(!priceAlerts.length){list.innerHTML='<div class="alert-empty">No alerts yet. Create one to track a target price.</div>';return;}
  list.innerHTML=priceAlerts.map(a=>{
    const current=watchlistPrices[a.symbol]?.price;
    const distance=current>0?Math.abs(a.target-current)/current*100:null;
    const live=current>0?'<span class="alert-live-price">LIVE '+price(current)+(distance===null?'':' · '+number(distance,2)+'% FROM TARGET')+'</span>':'<span class="alert-live-price">WAITING FOR LIVE PRICE</span>';
    return '<div class="alert-row"><div class="alert-row-main"><b class="alert-market">'+a.symbol.replace('USDT','')+'/USDT</b><span class="alert-condition">'+(a.direction==='above'?'Rises above':'Falls below')+' <b>'+price(a.target)+'</b></span>'+live+'</div><span class="alert-state '+(a.triggered?'triggered':'')+'">'+(a.triggered?'TRIGGERED':'WAITING')+'</span><button class="alert-remove" type="button" data-remove-alert="'+a.id+'" aria-label="Remove price alert">×</button></div>';
  }).join('');
}
function checkPriceAlerts(t){
  const current=Number(t.lastPrice);if(!(current>0))return;
  let changed=false;
  priceAlerts.forEach(a=>{
    if(a.triggered||a.symbol!==t.symbol)return;
    const hit=a.direction==='above'?current>=a.target:current<=a.target;
    if(hit){
      a.triggered=true;changed=true;
      notify(a.symbol.replace('USDT','')+' reached '+price(current)+' · alert target '+price(a.target));
    }
  });
  if(changed){savePriceAlerts();renderPriceAlerts();}
}
$('addAlert').addEventListener('click',()=>{
  const target=Number($('alertPrice').value),market=$('alertMarket').value,direction=$('alertDirection').value;
  if(!Number.isFinite(target)||target<=0){notify('Enter a valid target price.');$('alertPrice').focus();return;}
  if(priceAlerts.length>=50){notify('You can keep up to 50 price alerts.');return;}
  priceAlerts.unshift({id:Date.now(),symbol:market,direction,target,triggered:false});
  savePriceAlerts();renderPriceAlerts();$('alertPrice').value='';notify('Price alert created for '+market.replace('USDT','')+'.');
});
$('alertList').addEventListener('click',event=>{
  const remove=event.target.closest('[data-remove-alert]');if(!remove)return;
  priceAlerts=priceAlerts.filter(a=>a.id!==Number(remove.dataset.removeAlert));
  savePriceAlerts();renderPriceAlerts();
});
renderPriceAlerts();
$('clearTriggeredAlerts').addEventListener('click',()=>{
  const before=priceAlerts.length;
  priceAlerts=priceAlerts.filter(a=>!a.triggered);
  if(priceAlerts.length!==before){savePriceAlerts();renderPriceAlerts();notify('Triggered alerts cleared.');}
});
$('watchlistGrid').addEventListener('click',event=>{
  const toggle=event.target.closest('[data-watch-toggle]');
  if(toggle){
    const pair=toggle.dataset.watchToggle;
    watchlistSymbols=watchlistSymbols.includes(pair)?watchlistSymbols.filter(x=>x!==pair):[...watchlistSymbols,pair];
    try{localStorage.setItem(WATCHLIST_KEY,JSON.stringify(watchlistSymbols));}catch(error){console.warn('Could not save watchlist',error);}
    renderWatchlist();return;
  }
  const open=event.target.closest('[data-watch-open]');
  if(open){$('pairSelect').value=open.dataset.watchOpen;selectMarket(open.dataset.watchOpen);window.scrollTo({top:0,behavior:'smooth'});}
});



// ── Web3 wallet connection (read-only) ──
const walletOverlay=$('walletOverlay');
const walletState={provider:null,kind:null,address:null,chainId:null,wc:null};
const walletProjectKey='panther-walletconnect-project-id';
const chainNames={1:'Ethereum',10:'Optimism',137:'Polygon',42161:'Arbitrum One',8453:'Base',56:'BNB Smart Chain',43114:'Avalanche'};
const nativeSymbols={1:'ETH',10:'ETH',137:'POL',42161:'ETH',8453:'ETH',56:'BNB',43114:'AVAX'};
const shortAddress=a=>a?a.slice(0,6)+'…'+a.slice(-4):'';
function walletStatus(message,isError=false){$('walletModalStatus').textContent=message;$('walletModalStatus').classList.toggle('error',isError);}
function walletChainNumber(id){try{return Number(BigInt(id));}catch{return 0;}}
async function refreshWalletDetails(){
  if(!walletState.provider||!walletState.address)return;
  try{
    const chainHex=await walletState.provider.request({method:'eth_chainId'});
    walletState.chainId=chainHex;
    const chain=walletChainNumber(chainHex),name=chainNames[chain]||('Chain '+chain);
    $('walletNetwork').textContent=name;
    const raw=await walletState.provider.request({method:'eth_getBalance',params:[walletState.address,'latest']});
    const balance=Number(BigInt(raw))/1e18;
    $('walletBalanceValue').textContent=balance.toLocaleString('en-US',{maximumFractionDigits:6})+' '+(nativeSymbols[chain]||'NATIVE');
  }catch(error){$('walletBalanceValue').textContent='Unavailable';console.warn('Wallet balance lookup failed',error);}
}
function showWalletAccount(address,provider,kind){
  if(!address){clearWalletAccount();return;}
  walletState.address=address;walletState.provider=provider;walletState.kind=kind;
  $('walletAccountAddress').textContent=shortAddress(address);
  $('walletAccount').hidden=false;
  $('walletBtn').innerHTML=shortAddress(address)+' <span>↗</span>';
  walletStatus('Wallet connected. Account and native balance are read from the selected network.');
  refreshWalletDetails();
}
function clearWalletAccount(){
  walletState.address=null;walletState.provider=null;walletState.kind=null;walletState.chainId=null;
  $('walletAccount').hidden=true;$('walletBalanceValue').textContent='—';$('walletNetwork').textContent='—';
  $('walletBtn').innerHTML='Connect wallet <span>↗</span>';
}
function bindWalletEvents(provider,kind){
  provider.on?.('accountsChanged',accounts=>{if(accounts&&accounts.length)showWalletAccount(accounts[0],provider,kind);else{clearWalletAccount();walletStatus('Wallet disconnected from this site.');}});
  provider.on?.('chainChanged',()=>refreshWalletDetails());
  provider.on?.('disconnect',()=>{clearWalletAccount();walletStatus('Wallet connection closed.');});
}
async function connectMetaMask(){
  try{
    let provider=window.ethereum;
    if(!provider){walletStatus('MetaMask was not detected. Open Panther in the MetaMask browser or install the extension.',true);return;}
    if(provider.providers?.length)provider=provider.providers.find(p=>p.isMetaMask)||provider.providers[0];
    if(!provider.isMetaMask){walletStatus('An injected wallet was found, but it is not identified as MetaMask.',true);return;}
    walletStatus('Waiting for MetaMask approval…');
    const accounts=await provider.request({method:'eth_requestAccounts'});
    if(!accounts?.length)throw new Error('No account was authorized.');
    bindWalletEvents(provider,'metamask');showWalletAccount(accounts[0],provider,'metamask');
  }catch(error){walletStatus(error.code===4001?'Connection request was rejected.':(error.message||'Could not connect to MetaMask.'),true);}
}
async function connectWalletConnect(){
  const projectId=$('walletProjectId').value.trim();
  if(!projectId){walletStatus('Add a Reown / WalletConnect Project ID first. Create one at cloud.reown.com.',true);$('walletProjectId').focus();return;}
  localStorage.setItem(walletProjectKey,projectId);
  try{
    walletStatus('Loading WalletConnect…');
    const {default: EthereumProvider}=await import('https://esm.sh/@walletconnect/ethereum-provider');
    const provider=await EthereumProvider.init({
      projectId,chains:[1,10,137,42161,8453,56,43114],showQrModal:true,
      methods:['eth_sendTransaction','personal_sign','eth_signTypedData','eth_signTypedData_v4'],
      events:['chainChanged','accountsChanged'],
      metadata:{name:'Panther',description:'Panther Web3 market terminal',url:location.origin,icons:['https://iili.io/ox5dEsR.png']}
    });
    walletState.wc=provider;
    if(!provider.session)await provider.connect();
    const accounts=await provider.request({method:'eth_accounts'});
    if(!accounts?.length)throw new Error('No account was returned by WalletConnect.');
    bindWalletEvents(provider,'walletconnect');showWalletAccount(accounts[0],provider,'walletconnect');
  }catch(error){walletStatus(error.message||'WalletConnect could not start. Check the Project ID and try again.',true);console.error('WalletConnect error',error);}
}
$('walletBtn').addEventListener('click',()=>{walletOverlay.hidden=false;});
$('walletModalClose').addEventListener('click',()=>{walletOverlay.hidden=true;});
walletOverlay.addEventListener('click',event=>{if(event.target===walletOverlay)walletOverlay.hidden=true;});
$('connectMetaMask').addEventListener('click',connectMetaMask);
$('connectWalletConnect').addEventListener('click',connectWalletConnect);
$('walletProjectId').value=localStorage.getItem(walletProjectKey)||'';
$('walletDisconnect').addEventListener('click',async()=>{
  try{if(walletState.kind==='walletconnect'&&walletState.wc)await walletState.wc.disconnect();}
  catch(error){console.warn('WalletConnect disconnect error',error);}
  clearWalletAccount();walletStatus('Disconnected from Panther.');
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!walletOverlay.hidden)walletOverlay.hidden=true;});

$('submitOrder').addEventListener('click',openDemoPosition);
document.querySelectorAll('.side-toggle button').forEach(button=>button.addEventListener('click',()=>{
  document.querySelectorAll('.side-toggle button').forEach(item=>item.classList.remove('active'));
  button.classList.add('active');
  $('submitOrder').firstChild.textContent=button.dataset.side==='long'?'Preview long · demo ':'Preview short · demo ';
  updateOrderEstimate();
}));
leverage.addEventListener('input',()=>{$('levValue').textContent=leverage.value+'×';updateOrderEstimate();});
sizeInput.addEventListener('input',updateOrderEstimate);
document.querySelectorAll('.quick-sizes button').forEach(button=>button.addEventListener('click',()=>{sizeInput.value=button.dataset.size;updateOrderEstimate();}));

function updateOrderEstimate(){
  const notional=Number(sizeInput.value),lev=Number(leverage.value)||1;
  const side=document.querySelector('.side-toggle button.active')?.dataset.side||'long';
  const valid=Number.isFinite(notional)&&notional>0&&lastPrice>0;
  $('requiredMargin').textContent=valid?price(notional/lev):'—';
  $('estimatedFee').textContent=valid?price(notional*.0005):'—';
  if(valid){const liq=side==='long'?lastPrice*Math.max(0,1-1/lev+.005):lastPrice*(1+1/lev-.005);$('liquidationPrice').textContent=price(liq);}
  else $('liquidationPrice').textContent='—';
}
function openDemoPosition(){
  const notional=Number(sizeInput.value),lev=Number(leverage.value)||1;
  if(!Number.isFinite(notional)||notional<=0){notify('Enter a valid USD size first.');return;}
  if(!(lastPrice>0)){notify('Waiting for live market price.');return;}
  const margin=notional/lev;
  if(margin>demoBalance){notify('Not enough simulated balance for this margin.');return;}
  const side=document.querySelector('.side-toggle button.active')?.dataset.side||'long';
  demoBalance-=margin;
  demoPositions.unshift({id:nextPositionId++,symbol,side,notional,leverage:lev,entry:lastPrice,margin,lastMark:lastPrice});
  demoActivity.unshift({label:'Opened '+side.toUpperCase()+' '+base(),detail:price(notional)+' notional · '+lev+'×',time:new Date()});
  saveDemoState();renderPortfolio();notify('Demo position added to your simulated portfolio.');
}
function positionPnl(p){
  const mark=p.symbol===symbol&&lastPrice>0?lastPrice:(p.lastMark||p.entry);
  if(p.symbol===symbol&&lastPrice>0)p.lastMark=lastPrice;
  return (p.side==='long'?1:-1)*(mark-p.entry)/p.entry*p.notional;
}
function closeDemoPosition(id){
  const i=demoPositions.findIndex(p=>p.id===id);if(i<0)return;
  const p=demoPositions[i],pnl=positionPnl(p);
  demoBalance+=p.margin+pnl;demoPositions.splice(i,1);
  demoActivity.unshift({label:'Closed '+p.side.toUpperCase()+' '+p.symbol.replace('USDT',''),detail:'Realized '+(pnl>=0?'+':'')+price(pnl),time:new Date()});
  saveDemoState();renderPortfolio();notify('Demo position closed.');
}
function renderPortfolio(){
  const pnl=demoPositions.reduce((s,p)=>s+positionPnl(p),0),locked=demoPositions.reduce((s,p)=>s+p.margin,0);
  $('walletBalance').textContent=price(demoBalance);$('accountEquity').textContent=price(demoBalance+locked+pnl);
  $('unrealizedPnl').textContent=(pnl>=0?'+':'')+price(pnl);$('unrealizedPnl').className=pnl>=0?'up':'down';
  $('pnlPercent').textContent=(pnl>=0?'+':'')+number(pnl/10000*100,2)+'% return';$('positionCount').textContent=demoPositions.length;
  $('positionsList').innerHTML=demoPositions.length?demoPositions.map(p=>{
    const mark=p.symbol===symbol&&lastPrice>0?lastPrice:(p.lastMark||p.entry),v=positionPnl(p);
    return '<div class="position-row"><div><b>'+p.symbol.replace('USDT','')+'/USDT</b><small>'+p.side.toUpperCase()+' · '+p.leverage+'×</small></div><div><span>ENTRY</span><b>'+price(p.entry)+'</b></div><div><span>MARK</span><b>'+price(mark)+'</b></div><div><span>SIZE</span><b>'+price(p.notional)+'</b></div><div class="position-pnl '+(v>=0?'up':'down')+'"><span>P&amp;L</span><b>'+(v>=0?'+':'')+price(v)+'</b></div><button class="close-position" data-close-position="'+p.id+'">Close</button></div>';
  }).join(''):'<div class="empty-state">No open positions yet. Enter a size and open a demo position to add one.</div>';
  $('activityList').innerHTML=demoActivity.length?demoActivity.slice(0,6).map(x=>'<div class="activity-row"><div><b>'+x.label+'</b><small>'+x.detail+'</small></div><time>'+x.time.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'})+'</time></div>').join(''):'<div class="empty-state">Your demo activity will appear here.</div>';
}
$('positionsList').addEventListener('click',e=>{const b=e.target.closest('[data-close-position]');if(b)closeDemoPosition(Number(b.dataset.closePosition));});
$('resetPortfolio').addEventListener('click',()=>{demoBalance=10000;demoPositions=[];demoActivity=[];nextPositionId=1;saveDemoState();renderPortfolio();notify('Demo account reset to $10,000.');});

function setFeed(text,ok=false){$('feedStatus').textContent=text;$('feedStatus').classList.toggle('connected',ok);}
function setPrice(value){
  lastPrice=Number(value);$('currentPrice').textContent=price(lastPrice);$('orderPrice').textContent=price(lastPrice);
  updateOrderEstimate();renderPortfolio();
}
function update24h(t){
  dayStats=t;const change=Number(t.priceChangePercent||0),el=$('priceChange');
  el.textContent=(change>=0?'+':'')+number(change,2)+'% · 24H';el.className=change>=0?'up':'down';
  const vol=Number(t.quoteVolume||0);$('dayVolume').textContent=vol>=1e9?'$'+number(vol/1e9,2)+'B':vol>=1e6?'$'+number(vol/1e6,2)+'M':'$'+number(vol,0);
}
function updateTicker(t){
  const node=document.querySelector('[data-ticker="'+t.symbol+'"]');if(!node)return;
  node.querySelector('b').textContent=price(t.lastPrice);
  const change=Number(t.priceChangePercent||0),badge=node.querySelector('small');
  badge.textContent=(change>=0?'+':'')+number(change,2)+'%';badge.className=change>=0?'up':'down';
  updateWatchlistTicker(t);
  checkPriceAlerts(t);
  renderPriceAlerts();
}
function updateCandle(k){
  const c={time:k.t,open:+k.o,high:+k.h,low:+k.l,close:+k.c,volume:+k.v};
  const i=candles.findIndex(x=>x.time===c.time);if(i>=0)candles[i]=c;else candles.push(c);
  if(candles.length>180)candles=candles.slice(-180);
  setPrice(c.close);renderChart();updateCandleStats(c);
}
function updateCandleStats(c){$('candleOpen').textContent=number(c.open,2);$('candleHigh').textContent=number(c.high,2);$('candleLow').textContent=number(c.low,2);}
function renderChart(){
  const canvas=$('priceChart'),wrap=canvas.parentElement,rect=wrap.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const dpr=Math.min(window.devicePixelRatio||1,2),w=rect.width,h=rect.height-24;
  canvas.width=Math.floor(w*dpr);canvas.height=Math.floor(h*dpr);canvas.style.width=w+'px';canvas.style.height=h+'px';
  const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);if(!candles.length)return;
  const left=5,right=65,top=12,bottom=12,plotW=w-left-right,plotH=h-top-bottom,visible=candles.slice(-90);
  const lows=visible.map(c=>c.low),highs=visible.map(c=>c.high);let min=Math.min(...lows),max=Math.max(...highs),pad=(max-min)*.12||Math.abs(max)*.002;min-=pad;max+=pad;
  const y=v=>top+(max-v)/(max-min)*plotH;
  ctx.font='10px "DM Mono", monospace';ctx.textAlign='right';ctx.textBaseline='middle';
  for(let i=0;i<5;i++){const val=max-(max-min)*i/4,yy=top+plotH*i/4;ctx.strokeStyle='#263027';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right+5,yy);ctx.stroke();ctx.fillStyle='#7c887c';ctx.fillText(val.toLocaleString('en-US',{maximumFractionDigits:2}),w-5,yy);}
  const step=plotW/visible.length,cw=Math.max(2,Math.min(9,step*.62));
  visible.forEach((c,i)=>{const x=left+i*step+step/2,up=c.close>=c.open,col=up?'#b8f36b':'#ef7777';ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,y(c.high));ctx.lineTo(x,y(c.low));ctx.stroke();const bt=Math.min(y(c.open),y(c.close)),bh=Math.max(1,Math.abs(y(c.open)-y(c.close)));ctx.fillRect(x-cw/2,bt,cw,bh);});
  const last=visible[visible.length-1],py=y(last.close);ctx.setLineDash([4,4]);ctx.strokeStyle='#b8f36b88';ctx.beginPath();ctx.moveTo(left,py);ctx.lineTo(w-right+3,py);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle='#b8f36b';ctx.fillRect(w-right+5,py-9,60,18);ctx.fillStyle='#11170d';ctx.textAlign='center';ctx.fillText(number(last.close,last.close<1?5:2),w-right+35,py);
  const first=visible[0].time,lastTime=visible[visible.length-1].time;
  $('chartTimes').innerHTML=[0,.25,.5,.75,1].map(p=>{const d=new Date(first+(lastTime-first)*p);return '<span>'+d.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit',hour12:false})+'</span>';}).join('');
  $('chartLoading').hidden=true;
}
async function loadCandles(){
  $('chartLoading').hidden=false;$('chartLoading').textContent='Loading '+base()+' candles…';
  try{
    const response=await fetch(API+'/klines?symbol='+symbol+'&interval='+interval+'&limit=150',{cache:'no-store'});
    if(!response.ok)throw new Error('Binance REST HTTP '+response.status);
    const rows=await response.json();candles=rows.map(r=>({time:r[0],open:+r[1],high:+r[2],low:+r[3],close:+r[4],volume:+r[5]}));
    const last=candles[candles.length-1];if(last){setPrice(last.close);updateCandleStats(last);}
    renderChart();$('chartLoading').hidden=true;$('chartStatus').textContent='Candlesticks · Binance public data';
  }catch(error){$('chartLoading').hidden=false;$('chartLoading').textContent='Unable to load candles. Check connection or try again.';$('chartStatus').textContent='Feed unavailable';setFeed('REST ERROR');console.error(error);}
}
async function loadTicker(){
  try{
    const symbols=['BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT'];
    const results=await Promise.all(symbols.map(s=>fetch(API+'/ticker/24hr?symbol='+s,{cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('Ticker HTTP '+r.status);return r.json();})));
    results.forEach(t=>{updateTicker(t);if(t.symbol===symbol){update24h(t);setPrice(t.lastPrice);}});
    if(!socket||socket.readyState!==WebSocket.OPEN)setFeed('REST BACKUP',true);
  }catch(e){
    if(!socket||socket.readyState!==WebSocket.OPEN)setFeed('REST ERROR');
    console.warn('Ticker REST unavailable',e);
  }
}
function connectStreams(){
  clearTimeout(reconnectTimer);if(socket){socket.onclose=null;socket.close();}
  setFeed('CONNECTING');
  const streams=[symbol.toLowerCase()+'@kline_'+interval,...['btcusdt','ethusdt','solusdt','bnbusdt'].map(s=>s+'@ticker')];
  try{socket=new WebSocket(WS+streams.join('/'));}
  catch(e){setFeed('WS ERROR');reconnectTimer=setTimeout(connectStreams,5000);return;}
  socket.onopen=()=>{lastSocketMessageAt=Date.now();setFeed('LIVE',true);};
  socket.onmessage=event=>{
    lastSocketMessageAt=Date.now();
    try{const msg=JSON.parse(event.data),d=msg.data;if(!d)return;
      if(d.e==='kline'&&d.s===symbol)updateCandle(d.k);
      else if(d.e==='24hrTicker'){updateTicker(d);if(d.s===symbol)update24h(d);}
    }catch(e){console.warn('Bad market stream message',e);}
  };
  socket.onerror=()=>setFeed('WS ERROR');
  socket.onclose=()=>{setFeed('RECONNECTING');reconnectTimer=setTimeout(connectStreams,5000);};
}

let depthTimer=null,depthBusy=false;
function renderDepthSide(target,levels,side){
  let cumulative=0;
  const rows=levels.slice(0,8).map(level=>{
    const p=Number(level[0]),q=Number(level[1]);cumulative+=q;
    return {price:p,size:q,total:cumulative};
  });
  const maxTotal=rows.length?rows[rows.length-1].total:0;
  $(target).innerHTML=rows.map(row=>{
    const depth=maxTotal>0?Math.max(3,Math.min(100,row.total/maxTotal*100)):0;
    return '<div class="book-row '+side+'" style="--depth:'+depth.toFixed(2)+'%"><b>'+number(row.price,row.price<1?6:2)+'</b><span>'+number(row.size,4)+'</span><span>'+number(row.total,4)+'</span></div>';
  }).join('')||'<div class="empty-state">No depth available.</div>';
}
async function loadDepth(){
  if(depthBusy)return;depthBusy=true;
  try{
    const response=await fetch(API+'/depth?symbol='+symbol+'&limit=10',{cache:'no-store'});
    if(!response.ok)throw new Error('Depth HTTP '+response.status);
    const data=await response.json(),asks=data.asks||[],bids=data.bids||[];
    if(!asks.length||!bids.length)throw new Error('Empty order book');
    renderDepthSide('askBook',asks.slice(0,8),'sell');
    renderDepthSide('bidBook',bids.slice(0,8),'buy');
    const bestAsk=Number(asks[0][0]),bestBid=Number(bids[0][0]);
    const bidNotional=bids.slice(0,8).reduce((sum,level)=>sum+Number(level[0])*Number(level[1]),0);
    const askNotional=asks.slice(0,8).reduce((sum,level)=>sum+Number(level[0])*Number(level[1]),0);
    const depthTotal=bidNotional+askNotional;
    const bidShare=depthTotal>0?bidNotional/depthTotal*100:50;
    const askShare=100-bidShare;
    $('depthBalanceText').textContent=bidShare>=50?'BID SIDE +'+number(bidShare-50,1)+'%':'ASK SIDE +'+number(askShare-50,1)+'%';
    $('depthBidValue').textContent=number(bidShare,1)+'%';
    $('depthAskValue').textContent=number(askShare,1)+'%';
    $('depthBidBar').style.width=bidShare+'%';
    $('depthAskBar').style.width=askShare+'%';
    $('bookPair').textContent=base()+'/USDT';
    $('bookSpread').textContent=price(bestAsk-bestBid)+' ('+number((bestAsk-bestBid)/bestBid*100,3)+'%)';
    $('bookUpdated').textContent=new Date().toLocaleTimeString('en-US',{hour12:false});
    $('bookStatus').textContent='LIVE SNAPSHOT · 3S';
    document.querySelectorAll('.bookAsset').forEach(el=>el.textContent=base());
  }catch(error){
    $('bookStatus').textContent='DEPTH UNAVAILABLE';
    console.warn('Order book depth unavailable',error);
  }finally{depthBusy=false;}
}
function startDepthPolling(){
  clearInterval(depthTimer);loadDepth();depthTimer=setInterval(loadDepth,3000);
}

async function selectMarket(next){
  symbol=next;const b=base();$('pairTitle').innerHTML=b+' <span class="muted">/ USDT</span>';$('pairSelect').value=next;document.querySelectorAll('.market-choice').forEach(button=>{const active=button.dataset.pair===next;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});
  $('orderMarketLabel').textContent=b+'/USDT · DEMO';document.title='Panther — '+b+'/USDT Demo';
  $('chartLoading').hidden=false;if(socket){socket.onclose=null;socket.close();socket=null;}
  candles=[];await Promise.all([loadCandles(),loadTicker()]);connectStreams();loadDepth();
}
document.querySelectorAll('.tabs button[data-interval]').forEach(button=>button.addEventListener('click',()=>{
  interval=button.dataset.interval;document.querySelectorAll('.tabs button').forEach(item=>item.classList.toggle('selected',item===button));selectMarket(symbol);
}));
document.querySelectorAll('.market-choice').forEach(button=>button.addEventListener('click',()=>selectMarket(button.dataset.pair)));
$('pairSelect').addEventListener('change',e=>selectMarket(e.target.value));
window.addEventListener('resize',renderChart);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(!socket||socket.readyState>1))connectStreams();});
setInterval(()=>{
  if(document.hidden||!socket||socket.readyState!==WebSocket.OPEN||!lastSocketMessageAt)return;
  if(Date.now()-lastSocketMessageAt>20000){
    setFeed('STALE DATA');
    console.warn('Market stream inactive for over 20 seconds; reconnecting.');
    socket.close();
  }
},5000);
renderPortfolio();renderWatchlist();loadCandles();loadTicker();setInterval(loadTicker,15000);connectStreams();startDepthPolling();
